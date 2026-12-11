using System.Diagnostics;
using System.Diagnostics.Metrics;
using Microsoft.EntityFrameworkCore;
using StackExchange.Redis;

namespace Relay;

public sealed class Observability
{
    public long Requests;
    public long CacheHits;
    public long CacheMisses;
    public DateTime StartedAt { get; } = DateTime.UtcNow;
    public static readonly Meter Meter = new("Relay.Api", "1.0.0");
    public static readonly Histogram<double> Duration = Meter.CreateHistogram<double>("relay.http.duration", "ms");
    public static readonly Counter<long> RequestCounter = Meter.CreateCounter<long>("relay.http.requests");
}
public static class ObservabilityEndpoints
{
    public static void MapObservability(this WebApplication app, RouteGroupBuilder api)
    {
        app.MapGet("/health/live", () => Results.Ok(new { status = "healthy" }));
        app.MapGet("/health/ready", async (Sharding shards, IConnectionMultiplexer redis, CancellationToken ct) =>
        {
            try
            {
                foreach (var tenant in Sharding.TenantShards.Keys) { await using var db = shards.Open(tenant); if (!await db.Database.CanConnectAsync(ct)) return Results.StatusCode(503); }
                await redis.GetDatabase().PingAsync();
                return Results.Ok(new { status = "healthy" });
            }
            catch (Exception) { return Results.StatusCode(503); }
        });
        api.MapGet("/diagnostics", async (HttpContext http, Sharding shards, IConnectionMultiplexer redis, Observability metrics, Caching cache, CancellationToken ct) =>
        {
            var tenant = Sharding.Tenant(http.User); await using var db = shards.Open(tenant);
            var pending = await db.Outbox.CountAsync(m => m.Status == "pending" || m.Status == "processing", ct);
            var failed = await db.Outbox.CountAsync(m => m.Status == "failed", ct);
            return Results.Ok(new { mode = "api", runtime = $".NET {Environment.Version}", shard = Sharding.TenantShards[tenant], database = "connected", cache = redis.IsConnected && !cache.CircuitOpen ? "connected" : "degraded", outboxPending = pending, outboxFailed = failed, uptimeSeconds = (int)(DateTime.UtcNow - metrics.StartedAt).TotalSeconds, requests = Interlocked.Read(ref metrics.Requests), cacheHits = Interlocked.Read(ref metrics.CacheHits), cacheMisses = Interlocked.Read(ref metrics.CacheMisses) });
        });
        api.MapGet("/diagnostics/rate-limit", () => Results.Ok(new { message = "Request accepted by the dedicated 3/minute policy." }));
    }
}
