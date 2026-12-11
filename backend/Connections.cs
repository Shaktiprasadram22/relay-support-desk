using Microsoft.AspNetCore.WebUtilities;
using Npgsql;
using StackExchange.Redis;

namespace Relay;

/// <summary>Accept native local connection strings and managed-provider URLs without logging secrets.</summary>
public static class Connections
{
    public static string Postgres(string value, string? databaseOverride = null)
    {
        NpgsqlConnectionStringBuilder options;
        if (Uri.TryCreate(value, UriKind.Absolute, out var uri) && uri.Scheme is "postgres" or "postgresql")
        {
            if (string.IsNullOrEmpty(uri.Host) || uri.AbsolutePath.Length <= 1 || uri.Fragment.Length > 0)
                throw new ArgumentException("The PostgreSQL URL must include a host and database, without a fragment.");
            var credentials = uri.UserInfo.Split(':', 2);
            options = new NpgsqlConnectionStringBuilder
            {
                Host = uri.Host,
                Port = uri.Port > 0 ? uri.Port : 5432,
                Username = Uri.UnescapeDataString(credentials[0]),
                Password = credentials.Length == 2 ? Uri.UnescapeDataString(credentials[1]) : null,
                Database = Uri.UnescapeDataString(uri.AbsolutePath[1..]),
                SslMode = SslMode.Require,
                MaxPoolSize = 20
            };
            foreach (var (key, values) in QueryHelpers.ParseQuery(uri.Query))
            {
                if (values.Count != 1) throw new ArgumentException("Repeated PostgreSQL URL options are not supported.");
                switch (key.ToLowerInvariant())
                {
                    case "sslmode":
                        options.SslMode = values[0]?.ToLowerInvariant() switch
                        {
                            "disable" => SslMode.Disable,
                            "allow" => SslMode.Allow,
                            "prefer" => SslMode.Prefer,
                            "require" => SslMode.Require,
                            "verify-ca" => SslMode.VerifyCA,
                            "verify-full" => SslMode.VerifyFull,
                            _ => throw new ArgumentException("Unsupported PostgreSQL SSL mode.")
                        };
                        break;
                    case "connect_timeout":
                        if (!int.TryParse(values[0], out var timeout) || timeout < 1 || timeout > 300)
                            throw new ArgumentException("PostgreSQL connection timeout must be between 1 and 300 seconds.");
                        options.Timeout = timeout;
                        break;
                    default: throw new ArgumentException("Unsupported PostgreSQL URL option. Use a native Npgsql connection string for additional options.");
                }
            }
        }
        else options = new NpgsqlConnectionStringBuilder(value);
        if (!string.IsNullOrWhiteSpace(databaseOverride)) options.Database = databaseOverride;
        return options.ConnectionString;
    }

    public static ConfigurationOptions Redis(string value)
    {
        // A native endpoint such as "redis:6379" is also a syntactically valid opaque URI.
        // Only an explicit URL prefix selects URL parsing; ordinary endpoints go to StackExchange.Redis.
        if (!value.StartsWith("redis://", StringComparison.OrdinalIgnoreCase) &&
            !value.StartsWith("rediss://", StringComparison.OrdinalIgnoreCase))
            return ConfigurationOptions.Parse(value);
        if (!Uri.TryCreate(value, UriKind.Absolute, out var uri) ||
            string.IsNullOrEmpty(uri.Host) || uri.Query.Length > 0 || uri.Fragment.Length > 0)
            throw new ArgumentException("The Redis URL must include a host, without query options or a fragment.");
        var options = new ConfigurationOptions { Ssl = uri.Scheme == "rediss" };
        options.EndPoints.Add(uri.Host, uri.Port > 0 ? uri.Port : 6379);
        if (uri.UserInfo.Length > 0)
        {
            var credentials = uri.UserInfo.Split(':', 2);
            if (credentials.Length == 2)
            {
                options.User = Uri.UnescapeDataString(credentials[0]);
                options.Password = Uri.UnescapeDataString(credentials[1]);
            }
            else options.Password = Uri.UnescapeDataString(credentials[0]);
        }
        if (uri.AbsolutePath.Length > 1)
        {
            if (!int.TryParse(uri.AbsolutePath[1..], out var database) || database < 0)
                throw new ArgumentException("The Redis URL database must be a non-negative integer.");
            options.DefaultDatabase = database;
        }
        return options;
    }
}
