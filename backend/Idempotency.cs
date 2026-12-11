using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;

namespace Relay;

public static partial class Idempotency
{
    [GeneratedRegex("^[A-Za-z0-9._:-]{8,100}$")]
    private static partial Regex ValidKey();
    public static string Key(HttpRequest request)
    {
        var key = request.Headers["Idempotency-Key"].ToString();
        if (!ValidKey().IsMatch(key)) throw new ApiException(400, "Send an Idempotency-Key of 8–100 letters, numbers, dots, underscores, colons, or hyphens.");
        return key;
    }
    public static string Hash(TicketInput input) => Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(input)));
    public static async Task<IdempotencyRecord?> Existing(AppDbContext db, string key, string hash, CancellationToken ct)
    {
        var prior = await db.Idempotency.AsNoTracking().SingleOrDefaultAsync(r => r.Key == key, ct);
        if (prior is not null && prior.RequestHash != hash) throw new ApiException(409, "This idempotency key was already used with different content. Use a new key for a different request.");
        return prior;
    }
    public static Task LockTenant(AppDbContext db, CancellationToken ct) => db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({db.TenantId}, 0))", ct);
}
