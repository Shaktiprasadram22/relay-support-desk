using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace Relay;

public static class Seed
{
    private record Fixture(DateTime GeneratedAt, Ticket[] Tickets, Reply[] Replies, Audit[] Activity);
    public static async Task Initialize(Sharding shards, bool seed, CancellationToken ct = default)
    {
        Fixture? fixture = null;
        if (seed) fixture = JsonSerializer.Deserialize<Fixture>(await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "sample-data.json"), ct), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        foreach (var tenant in Sharding.TenantShards.Keys)
        {
            await using var db = shards.Open(tenant); await db.Database.MigrateAsync(ct);
            await using var tx = await db.Database.BeginTransactionAsync(ct); await Idempotency.LockTenant(db, ct);
            if (!await db.Tenants.AnyAsync(ct)) db.Tenants.Add(new TenantState { TenantId = tenant });
            if (fixture is not null && !await db.Tickets.AnyAsync(ct))
            {
                var shift = DateTime.UtcNow - fixture.GeneratedAt;
                var tickets = fixture.Tickets.Where(t => t.TenantId == tenant).ToArray();
                foreach (var ticket in tickets) { ticket.CreatedAt += shift; ticket.UpdatedAt += shift; ticket.DueAt += shift; }
                var replies = fixture.Replies.Where(r => r.TenantId == tenant).ToArray(); foreach (var reply in replies) reply.CreatedAt += shift;
                var audits = fixture.Activity.Where(a => a.TenantId == tenant).ToArray(); foreach (var audit in audits) audit.CreatedAt += shift;
                db.Tickets.AddRange(tickets); db.Replies.AddRange(replies); db.Audits.AddRange(audits);
            }
            await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
        }
    }
}
