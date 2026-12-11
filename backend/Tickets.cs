using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace Relay;

public static class Tickets
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    public static void MapTickets(this RouteGroupBuilder api)
    {
        api.MapGet("/tickets", async (HttpContext http, Sharding shards, CancellationToken ct) =>
        {
            await using var db = shards.Open(http.User);
            return Results.Ok(await Pagination.Read(db, TicketQuery.Parse(http.Request), ct));
        });
        api.MapGet("/tickets/{id}", async (string id, HttpContext http, Sharding shards, CancellationToken ct) =>
        {
            await using var db = shards.Open(http.User);
            var ticket = await db.Tickets.AsNoTracking().SingleOrDefaultAsync(t => t.Id == id, ct) ?? throw new ApiException(404, "This ticket could not be found in your workspace.");
            var etag = $"\"{ticket.Version}\"";
            http.Response.Headers.ETag = etag;
            if (http.Request.Headers.IfNoneMatch.ToString() == etag) return Results.StatusCode(304);
            var replies = await db.Replies.AsNoTracking().Where(r => r.TicketId == id).OrderBy(r => r.CreatedAt).ThenBy(r => r.Id).ToListAsync(ct);
            var activity = await db.Audits.AsNoTracking().Where(a => a.TicketId == id).OrderByDescending(a => a.CreatedAt).ThenByDescending(a => a.Id).Take(100).ToListAsync(ct);
            return Results.Ok(new { ticket, replies, activity });
        });
        api.MapPost("/tickets", Create).RequireAuthorization("agent");
        api.MapPatch("/tickets/{id}", Update).RequireAuthorization("agent");
        api.MapPost("/tickets/{id}/replies", AddReply).RequireAuthorization("agent");
        api.MapGet("/activity", async (HttpContext http, Sharding shards, CancellationToken ct) =>
        {
            await using var db = shards.Open(http.User);
            return Results.Ok(await db.Audits.AsNoTracking().OrderByDescending(a => a.CreatedAt).ThenByDescending(a => a.Id).Take(100).ToListAsync(ct));
        });
        api.MapGet("/notifications", async (HttpContext http, Sharding shards, CancellationToken ct) =>
        {
            await using var db = shards.Open(http.User);
            return Results.Ok(await db.Notifications.AsNoTracking().OrderByDescending(n => n.CreatedAt).Take(30).ToListAsync(ct));
        });
        api.MapGet("/summary", async (HttpContext http, Sharding shards, Caching cache, CancellationToken ct) =>
        {
            await using var db = shards.Open(http.User);
            var revision = await db.Tenants.Select(t => t.Revision).SingleAsync(ct);
            // Revision increments in the write transaction. A late cache-fill cannot poison a newer generation.
            var summary = await cache.Get($"relay:{db.TenantId}:summary:{revision}", token => ReadSummary(db, token), ct);
            return Results.Ok(summary);
        });
    }
    private static async Task<IResult> Create(TicketInput input, HttpContext http, Sharding shards, CancellationToken ct)
    {
        Rules.Validate(input); Rules.ValidateProperties(input.Priority, input.AssigneeId, category: input.Category);
        input = input with { Title = input.Title.Trim(), Description = input.Description.Trim(), RequesterName = input.RequesterName.Trim(), RequesterEmail = input.RequesterEmail.Trim() };
        Rules.Validate(input);
        var key = Idempotency.Key(http.Request); var hash = Idempotency.Hash(input);
        await using var db = shards.Open(http.User); await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await Idempotency.LockTenant(db, ct);
        var existing = await Idempotency.Existing(db, key, hash, ct);
        if (existing is not null) { http.Response.Headers["Idempotency-Replayed"] = "true"; return Results.Text(existing.ResponseJson, "application/json", statusCode: 201); }
        if (await db.Tickets.CountAsync(ct) >= 1000) throw new ApiException(409, "The sample workspace has reached its 1,000-ticket limit.");
        var now = DateTime.UtcNow;
        var ticket = new Ticket { TenantId = db.TenantId, Id = $"RL-{Guid.NewGuid().ToString("N")[..8].ToUpperInvariant()}", Title = input.Title, Description = input.Description, RequesterName = input.RequesterName, RequesterEmail = input.RequesterEmail, Category = input.Category, Priority = input.Priority, AssigneeId = input.AssigneeId, CreatedAt = now, UpdatedAt = now, DueAt = now.AddHours(input.Priority == "urgent" ? 4 : 24) };
        db.Tickets.Add(ticket); db.Record(ticket, Sharding.Actor(http.User), "created this ticket");
        var response = JsonSerializer.Serialize(ticket, Json);
        db.Idempotency.Add(new IdempotencyRecord { TenantId = db.TenantId, Key = key, RequestHash = hash, ResponseJson = response });
        await db.BumpRevision(ct); await db.SaveChangesAsync(ct); await transaction.CommitAsync(ct);
        http.Response.Headers.Location = $"/api/tickets/{ticket.Id}";
        return Results.Text(response, "application/json", statusCode: 201);
    }
    private static async Task<IResult> Update(string id, TicketUpdate change, HttpContext http, Sharding shards, CancellationToken ct)
    {
        Rules.ValidateProperties(change.Priority, change.AssigneeId, change.Status);
        var header = http.Request.Headers.IfMatch.ToString();
        if (header.Length < 3 || header[0] != '"' || header[^1] != '"' || !int.TryParse(header[1..^1], out var expected) || expected < 1)
            throw new ApiException(428, "Send the ticket ETag in If-Match before updating it.");
        if (expected != change.Version) throw new ApiException(400, "If-Match and the submitted version must agree.");
        await using var db = shards.Open(http.User); await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var ticket = await db.Tickets.SingleOrDefaultAsync(t => t.Id == id, ct) ?? throw new ApiException(404, "Ticket not found in your workspace.");
        if (ticket.Version != expected) throw new ApiException(412, "Someone updated this ticket. Reload the latest version before saving.");
        var changes = new List<string>();
        if (ticket.Status != change.Status) changes.Add($"changed status to {change.Status.Replace('_', ' ')}");
        if (ticket.Priority != change.Priority) changes.Add($"set priority to {change.Priority}");
        if (ticket.AssigneeId != change.AssigneeId) changes.Add(change.AssigneeId is null ? "removed the assignee" : $"assigned {Rules.Agents[change.AssigneeId]}");
        ticket.Status = change.Status; ticket.Priority = change.Priority; ticket.AssigneeId = change.AssigneeId; ticket.Version++; ticket.UpdatedAt = DateTime.UtcNow;
        db.Record(ticket, Sharding.Actor(http.User), changes.Count > 0 ? string.Join(" and ", changes) : "updated ticket properties");
        await db.SaveChangesAsync(ct); await db.BumpRevision(ct); await transaction.CommitAsync(ct);
        http.Response.Headers.ETag = $"\"{ticket.Version}\"";
        return Results.Ok(ticket);
    }
    private static async Task<IResult> AddReply(string id, ReplyInput input, HttpContext http, Sharding shards, CancellationToken ct)
    {
        Rules.Validate(input);
        if (string.IsNullOrWhiteSpace(input.Body)) throw new ApiException(400, "Write a message before sending it.");
        await using var db = shards.Open(http.User); await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var ticket = await db.Tickets.SingleOrDefaultAsync(t => t.Id == id, ct) ?? throw new ApiException(404, "Ticket not found in your workspace.");
        if (await db.Replies.CountAsync(r => r.TicketId == id, ct) >= 200) throw new ApiException(409, "This demo conversation has reached its 200-message limit.");
        var reply = new Reply { TenantId = db.TenantId, TicketId = id, Author = Sharding.Actor(http.User), Body = input.Body.Trim(), Internal = input.Internal };
        db.Replies.Add(reply); ticket.Version++; ticket.UpdatedAt = DateTime.UtcNow;
        db.Record(ticket, Sharding.Actor(http.User), input.Internal ? "added an internal note" : "replied to the conversation");
        await db.SaveChangesAsync(ct); await db.BumpRevision(ct); await transaction.CommitAsync(ct);
        return Results.Created($"/api/tickets/{id}", reply);
    }
    private static async Task<Summary> ReadSummary(AppDbContext db, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead, ct);
        var now = DateTime.UtcNow; var start = now.Date.AddDays(-6);
        var counts = await db.Tickets.AsNoTracking().GroupBy(_ => 1).Select(g => new
        {
            Total = g.Count(),
            Open = g.Count(t => t.Status == "open"),
            InProgress = g.Count(t => t.Status == "in_progress"),
            Waiting = g.Count(t => t.Status == "waiting"),
            Resolved = g.Count(t => t.Status == "resolved"),
            Unassigned = g.Count(t => t.AssigneeId == null && t.Status != "resolved"),
            Urgent = g.Count(t => t.Priority == "urgent" && t.Status != "resolved"),
            Overdue = g.Count(t => t.DueAt < now && t.Status != "resolved")
        }).SingleOrDefaultAsync(ct);
        var categories = await db.Tickets.AsNoTracking().GroupBy(t => t.Category).Select(g => new NamedCount(g.Key, g.Count())).ToArrayAsync(ct);
        var days = await db.Tickets.AsNoTracking().Where(t => t.CreatedAt >= start).GroupBy(t => t.CreatedAt.Date).Select(g => new { Date = g.Key, Count = g.Count() }).ToArrayAsync(ct);
        var agents = await db.Tickets.AsNoTracking().Where(t => t.Status != "resolved" && t.AssigneeId != null).GroupBy(t => t.AssigneeId).Select(g => new AgentCount(g.Key!, g.Count())).ToArrayAsync(ct);
        await tx.CommitAsync(ct);
        return new(counts?.Total ?? 0, counts?.Open ?? 0, counts?.InProgress ?? 0, counts?.Waiting ?? 0, counts?.Resolved ?? 0, counts?.Unassigned ?? 0, counts?.Urgent ?? 0, counts?.Overdue ?? 0,
            Rules.Categories.Select(c => new NamedCount(c, categories.FirstOrDefault(x => x.Name == c)?.Count ?? 0)).ToArray(),
            Enumerable.Range(0, 7).Select(i => new DayCount(start.AddDays(i).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), days.FirstOrDefault(d => d.Date == start.AddDays(i))?.Count ?? 0)).ToArray(),
            Rules.Agents.Keys.Select(id => new AgentCount(id, agents.FirstOrDefault(a => a.Id == id)?.Count ?? 0)).ToArray());
    }
}
