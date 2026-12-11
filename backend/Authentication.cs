using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;

namespace Relay;

public static class Authentication
{
    public static IServiceCollection AddRelayAuthentication(this IServiceCollection services, IConfiguration config)
    {
        services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer();
        services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme).Configure<IConfiguration>((o, settings) =>
        {
            var secret = settings["Auth:SigningKey"] ?? throw new InvalidOperationException("Auth:SigningKey must be configured through a secret.");
            if (Encoding.UTF8.GetByteCount(secret) < 32) throw new InvalidOperationException("Auth:SigningKey must contain at least 32 bytes.");
            o.MapInboundClaims = false;
            o.TokenValidationParameters = new TokenValidationParameters
            {
                ValidateIssuer = true,
                ValidIssuer = "relay",
                ValidateAudience = true,
                ValidAudience = "relay-api",
                ValidateLifetime = true,
                ValidateIssuerSigningKey = true,
                IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret)),
                ClockSkew = TimeSpan.FromSeconds(15),
                RoleClaimType = "role",
                NameClaimType = "display_name"
            };
        }).ValidateOnStart();
        services.AddAuthorizationBuilder().AddPolicy("agent", p => p.RequireRole("agent"));
        return services;
    }
    public static void MapDemoAuthentication(this WebApplication app)
    {
        app.MapPost("/api/auth/demo", (DemoLogin login, IConfiguration config) =>
        {
            if (!config.GetValue<bool>("Demo:Enabled")) throw new ApiException(404, "Demo login is disabled. Configure an identity provider before enabling production access.");
            if (!Sharding.TenantShards.ContainsKey(login.TenantId) || login.Role is not ("agent" or "viewer")) throw new ApiException(400, "Choose a valid demo workspace and role.");
            // These public sample identities intentionally have access to fictional data only.
            var userId = login.Role == "viewer" ? "viewer" : "maya";
            var name = login.Role == "viewer" ? "Demo viewer" : "Maya Chen";
            var token = new JwtSecurityToken(issuer: "relay", audience: "relay-api", expires: DateTime.UtcNow.AddHours(2),
                claims: [new Claim("sub", userId), new Claim("tenant", login.TenantId), new Claim("role", login.Role), new Claim("display_name", name)],
                signingCredentials: new SigningCredentials(new SymmetricSecurityKey(Encoding.UTF8.GetBytes(config["Auth:SigningKey"]!)), SecurityAlgorithms.HmacSha256));
            return Results.Ok(new { token = new JwtSecurityTokenHandler().WriteToken(token), tenantId = login.TenantId, userId, name, role = login.Role });
        }).RequireRateLimiting("login").WithTags("Demo authentication");
    }
}
