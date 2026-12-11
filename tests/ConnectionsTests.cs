using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Npgsql;
using Relay;
using Xunit;

public class ConnectionsTests
{
    [Fact]
    public void ManagedPostgresUrlPreservesEncodedCredentialsAndSelectsTheSecondDatabase()
    {
        var result = new NpgsqlConnectionStringBuilder(Connections.Postgres(
            "postgresql://demo%40user:p%3Aa%2Fss%3B%3Dword@db.example.com:5544/relay_alpha?sslmode=verify-full&connect_timeout=12", "relay_beta"));
        Assert.Equal("demo@user", result.Username);
        Assert.Equal("p:a/ss;=word", result.Password);
        Assert.Equal("db.example.com", result.Host);
        Assert.Equal(5544, result.Port);
        Assert.Equal("relay_beta", result.Database);
        Assert.Equal(SslMode.VerifyFull, result.SslMode);
        Assert.Equal(12, result.Timeout);
        Assert.Equal(20, result.MaxPoolSize);
    }

    [Fact]
    public void NativeLocalConnectionSettingsRemainSupported()
    {
        var postgres = new NpgsqlConnectionStringBuilder(Connections.Postgres("Host=localhost;Port=55432;Database=local_alpha;Username=relay;SSL Mode=Disable;Maximum Pool Size=9"));
        Assert.Equal("local_alpha", postgres.Database);
        Assert.Equal(SslMode.Disable, postgres.SslMode);
        Assert.Equal(9, postgres.MaxPoolSize);
        var redis = Connections.Redis("localhost:56379,defaultDatabase=1,abortConnect=false");
        Assert.Equal(1, redis.DefaultDatabase);
        Assert.False(redis.AbortOnConnectFail);
    }

    [Theory]
    [InlineData("redis://cache.internal:6379", false, null)]
    [InlineData("rediss://demo:p%3Aa%2Fss@cache.example.com:6380/2", true, 2)]
    public void ManagedRedisUrlsRetainTransportAndDatabase(string value, bool tls, int? database)
    {
        var result = Connections.Redis(value);
        Assert.Equal(tls, result.Ssl);
        Assert.Equal(database, result.DefaultDatabase);
        var endpoint = Assert.IsType<DnsEndPoint>(Assert.Single(result.EndPoints));
        Assert.Equal(tls ? 6380 : 6379, endpoint.Port);
        if (tls) { Assert.Equal("demo", result.User); Assert.Equal("p:a/ss", result.Password); }
    }

    [Fact]
    public void DockerRedisHostnameRemainsANativeEndpoint()
    {
        foreach (var value in new[] { "redis:6379", "redis:6379,abortConnect=false" })
        {
            var options = Connections.Redis(value);
            var endpoint = Assert.IsType<DnsEndPoint>(Assert.Single(options.EndPoints));
            Assert.Equal("redis", endpoint.Host);
            Assert.Equal(6379, endpoint.Port);
            Assert.False(options.Ssl);
        }
    }

    [Fact]
    public void UnknownConnectionOptionsFailInsteadOfSilentlyWeakeningConfiguration()
    {
        Assert.Throws<ArgumentException>(() => Connections.Postgres("postgresql://demo:example@db.example.com/alpha?sslmode=invalid"));
        Assert.Throws<ArgumentException>(() => Connections.Postgres("postgresql://demo:example@db.example.com/alpha?unknown=true"));
        Assert.Throws<ArgumentException>(() => Connections.Redis("rediss://cache.example.com/0?ssl=false"));
    }

    [Fact]
    public async Task MigrationsCreateASecondTenantDatabaseOnOnePostgresInstance()
    {
        var original = Environment.GetEnvironmentVariable("RELAY_TEST_ALPHA")
            ?? throw new InvalidOperationException("Run scripts/test-backend.sh with a dedicated test database.");
        var database = $"relay_test_cloud_{Guid.NewGuid():N}";
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:alpha"] = original,
            ["ConnectionStrings:beta"] = original,
            ["ShardDatabases:beta"] = database
        }).Build();
        try
        {
            using var shards = new Sharding(config);
            await using var beta = shards.Open("orbit");
            await beta.Database.MigrateAsync();
            beta.Tenants.Add(new TenantState { TenantId = "orbit" });
            await beta.SaveChangesAsync();
            Assert.True(await beta.Database.CanConnectAsync());
            Assert.Equal(database, beta.Database.GetDbConnection().Database);
            Assert.Single(await beta.Tenants.ToListAsync());
        }
        finally
        {
            // The generated identifier belongs only to this test; never drop an existing demo database.
            await using var admin = new NpgsqlConnection(original);
            await admin.OpenAsync();
            await using var drop = new NpgsqlCommand($"DROP DATABASE IF EXISTS \"{database}\" WITH (FORCE)", admin);
            await drop.ExecuteNonQueryAsync();
        }
    }
}
