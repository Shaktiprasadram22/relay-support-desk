using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using StackExchange.Redis;

namespace Relay;

public sealed class Caching(IConnectionMultiplexer redis, Observability metrics, ILogger<Caching> logger)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private readonly SemaphoreSlim[] stripes = Enumerable.Range(0, 64).Select(_ => new SemaphoreSlim(1, 1)).ToArray();
    private long retryAfter;
    public bool CircuitOpen => Environment.TickCount64 < Interlocked.Read(ref retryAfter);
    public async Task<T> Get<T>(string key, Func<CancellationToken, Task<T>> factory, CancellationToken ct)
    {
        // Bounded striped locks avoid an unbounded dictionary of user-controlled cache keys.
        var stripe = stripes[SHA256.HashData(Encoding.UTF8.GetBytes(key))[0] % stripes.Length];
        await stripe.WaitAsync(ct);
        try
        {
            if (!CircuitOpen)
            {
                try
                {
                    var cached = await redis.GetDatabase().StringGetAsync(key);
                    if (cached.HasValue) { Interlocked.Increment(ref metrics.CacheHits); return JsonSerializer.Deserialize<T>(cached.ToString(), Json)!; }
                }
                catch (RedisException e) { OpenCircuit(e); }
            }
            Interlocked.Increment(ref metrics.CacheMisses);
            var value = await factory(ct);
            if (!CircuitOpen)
            {
                try { await redis.GetDatabase().StringSetAsync(key, JsonSerializer.Serialize(value, Json), TimeSpan.FromSeconds(40 + Random.Shared.Next(10))); }
                catch (RedisException e) { OpenCircuit(e); }
            }
            return value;
        }
        finally { stripe.Release(); }
    }
    private void OpenCircuit(Exception exception)
    {
        Interlocked.Exchange(ref retryAfter, Environment.TickCount64 + 10000);
        logger.LogWarning(exception, "Redis cache circuit opened for 10 seconds; using authoritative database reads");
    }
}
