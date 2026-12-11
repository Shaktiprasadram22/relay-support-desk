using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Relay;

/// <summary>Only verified identity claims choose a tenant. No request header can choose a database.</summary>
public sealed class Sharding : IDisposable
{
    private readonly Dictionary<string, NpgsqlDataSource> sources;
    public static readonly Dictionary<string, string> TenantShards = new() { ["northstar"] = "alpha", ["orbit"] = "beta" };
    public Sharding(IConfiguration config)
    {
        sources = new[] { "alpha", "beta" }.ToDictionary(name => name, name => NpgsqlDataSource.Create(Connections.Postgres(
            config.GetConnectionString(name) ?? throw new InvalidOperationException($"ConnectionStrings:{name} is required."),
            config[$"ShardDatabases:{name}"])));
    }
    public AppDbContext Open(string tenant)
    {
        if (!TenantShards.TryGetValue(tenant, out var shard)) throw new ApiException(403, "This workspace is not available to your identity.");
        return new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseNpgsql(sources[shard], o => o.CommandTimeout(15)).Options, tenant);
    }
    public AppDbContext Open(ClaimsPrincipal user) => Open(Tenant(user));
    public static string Tenant(ClaimsPrincipal user) => user.FindFirstValue("tenant") ?? throw new ApiException(401, "Sign in to a workspace first.");
    public static string Actor(ClaimsPrincipal user) => user.FindFirstValue("display_name") ?? "Support agent";
    public void Dispose() { foreach (var source in sources.Values) source.Dispose(); }
}
