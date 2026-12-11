using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Relay;
using StackExchange.Redis;
using Xunit;

[assembly: CollectionBehavior(DisableTestParallelization = true)]

public class RelayFactory : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.ConfigureAppConfiguration((_, config) => config.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:alpha"] = Required("RELAY_TEST_ALPHA"),
            ["ConnectionStrings:beta"] = Required("RELAY_TEST_BETA"),
            ["ConnectionStrings:redis"] = Environment.GetEnvironmentVariable("RELAY_TEST_REDIS") ?? "localhost:56379,defaultDatabase=1",
            ["Auth:SigningKey"] = "relay-integration-test-signing-key-32bytes-never-for-hosting",
            ["Demo:Enabled"] = "true",
            ["Demo:Seed"] = "true",
            ["Database:Initialize"] = "true",
            ["Jobs:Enabled"] = "false"
        }));
    }
    private static string Required(string key) => Environment.GetEnvironmentVariable(key) ?? throw new InvalidOperationException($"Set {key} to a dedicated test database. Run scripts/test-backend.sh.");
    public async Task<HttpClient> Agent(string tenant = "northstar", string role = "agent")
    {
        var client = CreateClient(); var login = await client.PostAsJsonAsync("/api/auth/demo", new { tenantId = tenant, role }); login.EnsureSuccessStatusCode();
        var token = (await login.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("token").GetString();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token); return client;
    }
}

public class ApiTests(RelayFactory factory) : IClassFixture<RelayFactory>
{
    private static TicketInput Input(string? title = null) => new(title ?? $"Integration ticket {Guid.NewGuid():N}", "A meaningful description for the integration test.", "Demo Customer", "customer@example.com", "Technical", "normal", null);
    private static async Task<HttpResponseMessage> Create(HttpClient client, TicketInput input, string? key = null)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/tickets") { Content = JsonContent.Create(input) }; request.Headers.Add("Idempotency-Key", key ?? Guid.NewGuid().ToString()); return await client.SendAsync(request);
    }
    private static async Task<Ticket> New(HttpClient client) { var response = await Create(client, Input()); response.EnsureSuccessStatusCode(); return (await response.Content.ReadFromJsonAsync<Ticket>())!; }
    private static Task<HttpResponseMessage> Update(HttpClient client, Ticket ticket, string status = "in_progress")
    {
        var request = new HttpRequestMessage(HttpMethod.Patch, $"/api/tickets/{ticket.Id}") { Content = JsonContent.Create(new TicketUpdate(status, ticket.Priority, ticket.AssigneeId, ticket.Version)) }; request.Headers.IfMatch.Add(new EntityTagHeaderValue($"\"{ticket.Version}\"")); return client.SendAsync(request);
    }
    [Fact]
    public async Task AuthenticationIsRequired()
    {
        using var client = factory.CreateClient(); Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/tickets")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/auth/demo", new { tenantId = "other-company", role = "agent" })).StatusCode);
    }
    [Fact]
    public async Task ErrorsRetainTraceAndSecurityHeaders()
    {
        using var client = await factory.Agent(); var response = await client.GetAsync("/api/tickets?pageSize=500");
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("nosniff", response.Headers.GetValues("X-Content-Type-Options").Single());
        Assert.True(response.Headers.CacheControl!.NoStore); Assert.True(response.Headers.Contains("Server-Timing"));
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(response.Headers.GetValues("X-Trace-Id").Single(), problem.GetProperty("traceId").GetString());
    }
    [Fact]
    public async Task TenantIsolationIgnoresSpoofedHeaders()
    {
        using var north = await factory.Agent(); using var orbit = await factory.Agent("orbit"); var ticket = await New(north);
        orbit.DefaultRequestHeaders.Add("X-Tenant-Id", "northstar");
        Assert.Equal(HttpStatusCode.NotFound, (await orbit.GetAsync($"/api/tickets/{ticket.Id}")).StatusCode);
        var page = await orbit.GetFromJsonAsync<Paged<Ticket>>("/api/tickets"); Assert.All(page!.Items, t => Assert.Equal("orbit", t.TenantId));
    }
    [Fact]
    public async Task ViewersCannotWriteEvenWhenCallingApiDirectly()
    {
        using var viewer = await factory.Agent(role: "viewer"); Assert.Equal(HttpStatusCode.OK, (await viewer.GetAsync("/api/tickets")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await Create(viewer, Input())).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await viewer.PostAsJsonAsync("/api/exports", new { })).StatusCode);
    }
    [Fact]
    public async Task InvalidInputAndUnboundedPaginationAreRejected()
    {
        using var client = await factory.Agent();
        foreach (var path in new[] { "/api/tickets?pageSize=10000", "/api/tickets?page=-1", "/api/tickets?cursor=not-base64", "/api/tickets?status=unknown" }) Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync(path)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Create(client, Input() with { Title = "x", RequesterEmail = "invalid" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/tickets", Input())).StatusCode);
    }
    [Fact]
    public async Task CursorPaginationIsStableAndScoped()
    {
        using var client = await factory.Agent(); var first = (await client.GetFromJsonAsync<Paged<Ticket>>("/api/tickets?pageSize=5"))!; Assert.Equal(5, first.Items.Count); Assert.NotNull(first.NextCursor);
        await New(client); // New rows ahead of the cursor must not shift the next page.
        var second = (await client.GetFromJsonAsync<Paged<Ticket>>($"/api/tickets?pageSize=5&cursor={Uri.EscapeDataString(first.NextCursor!)}"))!;
        Assert.Empty(first.Items.Select(t => t.Id).Intersect(second.Items.Select(t => t.Id)));
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync($"/api/tickets?status=open&cursor={Uri.EscapeDataString(first.NextCursor!)}")).StatusCode);
        Assert.All(second.Items, t => Assert.True(t.CreatedAt <= first.Items.Last().CreatedAt));
    }
    [Fact]
    public async Task IdempotentRetriesReturnExactlyTheOriginalResponse()
    {
        using var client = await factory.Agent(); var key = Guid.NewGuid().ToString(); var input = Input();
        var first = await Create(client, input, key); var second = await Create(client, input, key);
        Assert.Equal(HttpStatusCode.Created, first.StatusCode); Assert.Equal(HttpStatusCode.Created, second.StatusCode);
        Assert.Equal(await first.Content.ReadAsStringAsync(), await second.Content.ReadAsStringAsync()); Assert.Equal("true", second.Headers.GetValues("Idempotency-Replayed").Single());
        Assert.Equal(HttpStatusCode.Conflict, (await Create(client, input with { Title = "Different payload for same request key" }, key)).StatusCode);
    }
    [Fact]
    public async Task ConcurrentDuplicateCreationCommitsOnce()
    {
        using var client = await factory.Agent(); var key = Guid.NewGuid().ToString(); var input = Input();
        var responses = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => Create(client, input, key)));
        Assert.All(responses, r => Assert.Equal(HttpStatusCode.Created, r.StatusCode));
        var bodies = await Task.WhenAll(responses.Select(r => r.Content.ReadAsStringAsync())); Assert.Single(bodies.Distinct());
        await using var db = factory.Services.GetRequiredService<Sharding>().Open("northstar");
        Assert.Equal(1, await db.Tickets.CountAsync(t => t.Title == input.Title)); Assert.Equal(1, await db.Idempotency.CountAsync(r => r.Key == key));
    }
    [Fact]
    public async Task ConcurrentEditorsCannotSilentlyOverwriteEachOther()
    {
        using var client = await factory.Agent(); var ticket = await New(client);
        var responses = await Task.WhenAll(Update(client, ticket, "waiting"), Update(client, ticket, "resolved"));
        Assert.Single(responses, r => r.StatusCode == HttpStatusCode.OK); Assert.Single(responses, r => r.StatusCode == HttpStatusCode.PreconditionFailed);
        var missing = await client.PatchAsJsonAsync($"/api/tickets/{ticket.Id}", new TicketUpdate("open", "normal", null, 2)); Assert.Equal((HttpStatusCode)428, missing.StatusCode);
    }
    [Fact]
    public async Task EtagsRevalidateAndChangeAfterWrites()
    {
        using var client = await factory.Agent(); var ticket = await New(client); var detail = await client.GetAsync($"/api/tickets/{ticket.Id}"); Assert.Equal("\"1\"", detail.Headers.ETag!.Tag);
        var request = new HttpRequestMessage(HttpMethod.Get, $"/api/tickets/{ticket.Id}"); request.Headers.IfNoneMatch.Add(detail.Headers.ETag); Assert.Equal(HttpStatusCode.NotModified, (await client.SendAsync(request)).StatusCode);
        (await Update(client, ticket)).EnsureSuccessStatusCode(); var refreshed = await client.GetAsync($"/api/tickets/{ticket.Id}"); Assert.Equal("\"2\"", refreshed.Headers.ETag!.Tag);
    }
    [Fact]
    public async Task CacheGenerationChangesInTheWriteTransaction()
    {
        using var client = await factory.Agent(); var before = (await client.GetFromJsonAsync<Summary>("/api/summary"))!;
        await client.GetAsync("/api/summary"); await New(client); var after = (await client.GetFromJsonAsync<Summary>("/api/summary"))!; Assert.Equal(before.Total + 1, after.Total);
        var diagnostics = await client.GetFromJsonAsync<JsonElement>("/api/diagnostics"); Assert.True(diagnostics.GetProperty("cacheHits").GetInt64() > 0);
    }
    [Fact]
    public async Task TicketAuditAndOutboxAreCommittedTogether()
    {
        using var client = await factory.Agent(); var ticket = await New(client);
        await using var db = factory.Services.GetRequiredService<Sharding>().Open("northstar");
        Assert.True(await db.Audits.AnyAsync(a => a.TicketId == ticket.Id)); Assert.True(await db.Outbox.AnyAsync(m => m.Payload.Contains(ticket.Id)));
        var before = await db.Tickets.CountAsync(); await Create(client, Input() with { Priority = "invalid" }); Assert.Equal(before, await db.Tickets.CountAsync());
    }
    [Fact]
    public async Task RepliesAreTenantScopedAndVersioned()
    {
        using var client = await factory.Agent(); var ticket = await New(client);
        (await client.PostAsJsonAsync($"/api/tickets/{ticket.Id}/replies", new ReplyInput("A private team note.", true))).EnsureSuccessStatusCode();
        var detail = await client.GetFromJsonAsync<JsonElement>($"/api/tickets/{ticket.Id}"); Assert.Equal(2, detail.GetProperty("ticket").GetProperty("version").GetInt32()); Assert.True(detail.GetProperty("replies")[0].GetProperty("internal").GetBoolean());
    }
    [Fact]
    public async Task ExpiredLeasesRecoverAndDeliveryIsIdempotent()
    {
        var shards = factory.Services.GetRequiredService<Sharding>(); var jobs = factory.Services.GetRequiredService<Jobs>();
        var message = new OutboxMessage { TenantId = "orbit", Type = "notification", Payload = "Lease recovery test", Status = "processing", LockedUntil = DateTime.UtcNow.AddMinutes(-1), LeaseToken = "abandoned" };
        await using (var db = shards.Open("orbit")) { db.Outbox.Add(message); await db.SaveChangesAsync(); }
        await jobs.Drain("orbit", default); await jobs.Drain("orbit", default);
        await using var verify = shards.Open("orbit"); Assert.Equal("completed", (await verify.Outbox.SingleAsync(m => m.Id == message.Id)).Status); Assert.Equal(1, await verify.Notifications.CountAsync(n => n.Id == message.Id));
    }
    [Fact]
    public async Task PoisonMessagesReachADeadLetterState()
    {
        var shards = factory.Services.GetRequiredService<Sharding>(); var message = new OutboxMessage { TenantId = "orbit", Type = "invalid-test-message", Attempts = 4 };
        await using (var db = shards.Open("orbit")) { db.Outbox.Add(message); await db.SaveChangesAsync(); }
        await factory.Services.GetRequiredService<Jobs>().Drain("orbit", default);
        await using var verify = shards.Open("orbit"); var stored = await verify.Outbox.SingleAsync(m => m.Id == message.Id); Assert.Equal("failed", stored.Status); Assert.Equal(5, stored.Attempts);
    }
    [Fact]
    public async Task ExportsRunAsDurableJobsAndRemainTenantScoped()
    {
        using var orbit = await factory.Agent("orbit"); var response = await orbit.PostAsJsonAsync("/api/exports", new { }); Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
        var job = (await response.Content.ReadFromJsonAsync<ExportView>())!; Assert.Equal("pending", job.Status);
        await factory.Services.GetRequiredService<Jobs>().Drain("orbit", default);
        var ready = (await orbit.GetFromJsonAsync<ExportView>($"/api/exports/{job.Id}"))!; Assert.Equal("completed", ready.Status); Assert.Contains("ID,Subject,Status", ready.Result);
        using var north = await factory.Agent(); Assert.Equal(HttpStatusCode.NotFound, (await north.GetAsync($"/api/exports/{job.Id}")).StatusCode);
        Assert.StartsWith("\"'=", Jobs.Csv("=HYPERLINK(\"bad\")"));
    }
    [Fact]
    public async Task RedisRateLimitIsSharedAcrossApiInstances()
    {
        using var client = await factory.Agent(); await factory.Services.GetRequiredService<IConnectionMultiplexer>().GetDatabase().KeyDeleteAsync("relay:rate:northstar:maya:probe");
        for (var i = 0; i < 3; i++) Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/diagnostics/rate-limit")).StatusCode);
        await using var replica = new RelayFactory(); using var second = await replica.Agent(); var rejected = await second.GetAsync("/api/diagnostics/rate-limit");
        Assert.Equal(HttpStatusCode.TooManyRequests, rejected.StatusCode); Assert.NotNull(rejected.Headers.RetryAfter); Assert.Equal("shared", rejected.Headers.GetValues("X-RateLimit-Scope").Single());
    }
}
