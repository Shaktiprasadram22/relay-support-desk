using System.Security.Claims;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using StackExchange.Redis;

namespace Relay;

public static class RateLimiting
{
    public static IServiceCollection AddRelayRateLimits(this IServiceCollection services)
    {
        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = 429;
            options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(http => RateLimitPartition.GetTokenBucketLimiter(
                http.User.Identity?.IsAuthenticated == true ? $"{http.User.FindFirstValue("tenant")}:{http.User.FindFirstValue("sub")}" : http.Connection.RemoteIpAddress?.ToString() ?? "anonymous",
                _ => new TokenBucketRateLimiterOptions { TokenLimit = 600, TokensPerPeriod = 600, ReplenishmentPeriod = TimeSpan.FromMinutes(1), AutoReplenishment = true, QueueLimit = 0 }));
            options.AddConcurrencyLimiter("api", o => { o.PermitLimit = 24; o.QueueLimit = 0; });
            options.AddPolicy("login", http => RateLimitPartition.GetFixedWindowLimiter(http.Connection.RemoteIpAddress?.ToString() ?? "unknown", _ => new FixedWindowRateLimiterOptions { PermitLimit = 20, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
            options.OnRejected = async (context, ct) =>
            {
                var seconds = context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retry) ? Math.Max(1, (int)Math.Ceiling(retry.TotalSeconds)) : 1;
                context.HttpContext.Response.Headers.RetryAfter = seconds.ToString();
                await Results.Problem(statusCode: 429, detail: "The service is at its request limit. Wait and try again.").ExecuteAsync(context.HttpContext);
            };
        });
        return services;
    }
}

public sealed class SharedRateLimitMiddleware(RequestDelegate next)
{
    // Counter creation and expiry are atomic across every API replica.
    private const string Script = "local count=redis.call('INCR',KEYS[1]); if count==1 then redis.call('EXPIRE',KEYS[1],60) end; return {count,redis.call('TTL',KEYS[1])}";
    public async Task InvokeAsync(HttpContext context, IConnectionMultiplexer redis, ILogger<SharedRateLimitMiddleware> logger)
    {
        if (context.User.Identity?.IsAuthenticated != true || !context.Request.Path.StartsWithSegments("/api")) { await next(context); return; }
        var probe = context.Request.Path == "/api/diagnostics/rate-limit";
        var write = context.Request.Method is not ("GET" or "HEAD");
        var limit = probe ? 3 : write ? 60 : 300;
        var key = $"relay:rate:{Sharding.Tenant(context.User)}:{context.User.FindFirstValue("sub")}:{(probe ? "probe" : write ? "write" : "read")}";
        try
        {
            var result = (RedisResult[])(await redis.GetDatabase().ScriptEvaluateAsync(Script, [new RedisKey(key)]))!;
            var used = (int)result[0]; var ttl = Math.Max(1, (int)result[1]);
            context.Response.Headers["RateLimit-Limit"] = limit.ToString();
            context.Response.Headers["RateLimit-Remaining"] = Math.Max(0, limit - used).ToString();
            context.Response.Headers["RateLimit-Reset"] = ttl.ToString();
            context.Response.Headers["X-RateLimit-Scope"] = "shared";
            if (used > limit) { context.Response.Headers.RetryAfter = ttl.ToString(); await Results.Problem(statusCode: 429, detail: "You’ve reached this action’s request limit. Wait for Retry-After before retrying.").ExecuteAsync(context); return; }
        }
        catch (RedisException e)
        {
            logger.LogWarning(e, "Shared rate limiter unavailable; the instance token bucket remains active");
            context.Response.Headers["X-RateLimit-Scope"] = "instance-fallback";
        }
        await next(context);
    }
}
