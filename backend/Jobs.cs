using System.Text;
using Microsoft.EntityFrameworkCore;

namespace Relay;

/// <summary>Database-backed work with expiring leases. Effects and completion commit together.</summary>
public sealed class Jobs(Sharding shards, ILogger<Jobs> logger, IConfiguration config) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!config.GetValue("Jobs:Enabled", true)) return;
        while (!stoppingToken.IsCancellationRequested)
        {
            foreach (var tenant in Sharding.TenantShards.Keys)
            {
                try { await Drain(tenant, stoppingToken); }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { return; }
                catch (Exception e) { logger.LogError(e, "Outbox polling failed for tenant {Tenant}", tenant); }
            }
            await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
        }
    }
    public async Task Drain(string tenant, CancellationToken ct)
    {
        for (var i = 0; i < 10; i++) { var message = await Claim(tenant, ct); if (message is null) return; await Deliver(message, ct); }
    }
    private async Task<OutboxMessage?> Claim(string tenant, CancellationToken ct)
    {
        await using var db = shards.Open(tenant); await using var tx = await db.Database.BeginTransactionAsync(ct);
        // Row locks + SKIP LOCKED let additional workers claim other work without duplicate ownership.
        var rows = await db.Outbox.FromSqlInterpolated($"""
            SELECT * FROM "Outbox" WHERE "TenantId" = {tenant}
            AND ("Status" = 'pending' OR ("Status" = 'processing' AND "LockedUntil" < now()))
            AND "AvailableAt" <= now() ORDER BY "CreatedAt" LIMIT 1 FOR UPDATE SKIP LOCKED
            """).IgnoreQueryFilters().ToListAsync(ct);
        var item = rows.FirstOrDefault(); if (item is null) return null;
        item.Status = "processing"; item.Attempts++; item.LockedUntil = DateTime.UtcNow.AddSeconds(30); item.LeaseToken = Guid.NewGuid().ToString("N");
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct); return item;
    }
    private async Task Deliver(OutboxMessage claimed, CancellationToken ct)
    {
        try
        {
            await using var db = shards.Open(claimed.TenantId); await using var tx = await db.Database.BeginTransactionAsync(ct);
            // Lock the lease row until effects commit. A stale worker cannot finish a reassigned lease.
            var rows = await db.Outbox.FromSqlInterpolated($"SELECT * FROM \"Outbox\" WHERE \"TenantId\" = {claimed.TenantId} AND \"Id\" = {claimed.Id} FOR UPDATE").IgnoreQueryFilters().ToListAsync(ct);
            var item = rows.Single(); if (item.LeaseToken != claimed.LeaseToken || item.Status != "processing") return;
            if (item.Type == "notification")
            {
                if (!await db.Notifications.AnyAsync(n => n.Id == item.Id, ct)) db.Notifications.Add(new Notification { Id = item.Id, TenantId = item.TenantId, Message = item.Payload });
            }
            else if (item.Type == "export")
            {
                var tickets = await db.Tickets.AsNoTracking().OrderByDescending(t => t.CreatedAt).ThenByDescending(t => t.Id).Take(1000).Select(t => new { t.Id, t.Title, t.Status, t.Priority, t.RequesterName, t.CreatedAt }).ToListAsync(ct);
                var csv = new StringBuilder("ID,Subject,Status,Priority,Requester,Created\r\n");
                foreach (var t in tickets) csv.AppendLine(string.Join(',', new[] { t.Id, t.Title, t.Status, t.Priority, t.RequesterName, t.CreatedAt.ToString("O") }.Select(Csv)));
                item.Result = csv.ToString();
            }
            else throw new InvalidOperationException($"Unknown outbox type: {item.Type}");
            item.Status = "completed"; item.LockedUntil = null; item.LastError = null;
            await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
            logger.LogInformation("Outbox {MessageId} completed for tenant {Tenant} on attempt {Attempt}", item.Id, item.TenantId, item.Attempts);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        catch (Exception e)
        {
            logger.LogWarning(e, "Outbox {MessageId} failed on attempt {Attempt}", claimed.Id, claimed.Attempts);
            await using var db = shards.Open(claimed.TenantId);
            var dead = claimed.Attempts >= 5; var next = DateTime.UtcNow.AddSeconds(Math.Pow(2, Math.Min(claimed.Attempts, 6)) + Random.Shared.NextDouble());
            await db.Outbox.Where(m => m.Id == claimed.Id && m.LeaseToken == claimed.LeaseToken && m.Status == "processing").ExecuteUpdateAsync(s => s.SetProperty(m => m.Status, dead ? "failed" : "pending").SetProperty(m => m.AvailableAt, next).SetProperty(m => m.LockedUntil, (DateTime?)null).SetProperty(m => m.LastError, e.GetType().Name), ct);
        }
    }
    public static string Csv(string value)
    {
        // Spreadsheet formula injection is distinct from CSV quoting.
        if (value.Length > 0 && "=+-@\t\r\n".Contains(value[0])) value = "'" + value;
        return "\"" + value.Replace("\"", "\"\"") + "\"";
    }
    public static void MapExports(RouteGroupBuilder api)
    {
        api.MapPost("/exports", async (HttpContext http, Sharding shards, CancellationToken ct) =>
        {
            await using var db = shards.Open(http.User); await using var tx = await db.Database.BeginTransactionAsync(ct);
            await Idempotency.LockTenant(db, ct);
            if (await db.Outbox.CountAsync(m => m.Type == "export" && (m.Status == "pending" || m.Status == "processing"), ct) >= 5) throw new ApiException(429, "Five exports are already queued. Wait for one to finish.");
            var job = new OutboxMessage { TenantId = db.TenantId, Type = "export" }; db.Outbox.Add(job); await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
            return Results.Accepted($"/api/exports/{job.Id}", View(job));
        }).RequireAuthorization("agent");
        api.MapGet("/exports/{id}", async (string id, HttpContext http, Sharding shards, CancellationToken ct) =>
        {
            await using var db = shards.Open(http.User); var job = await db.Outbox.AsNoTracking().SingleOrDefaultAsync(m => m.Id == id && m.Type == "export", ct) ?? throw new ApiException(404, "Export not found in this workspace.");
            return Results.Ok(View(job));
        });
    }
    private static ExportView View(OutboxMessage m) => new(m.Id, m.Status, m.CreatedAt, m.Attempts, m.Result);
}
