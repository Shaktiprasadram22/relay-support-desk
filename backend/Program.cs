using System.Diagnostics;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Relay;
using StackExchange.Redis;

var builder = WebApplication.CreateBuilder(args);
builder.Logging.ClearProviders(); builder.Logging.AddJsonConsole();
builder.WebHost.ConfigureKestrel(o => { o.Limits.MaxRequestBodySize = 32 * 1024; o.Limits.RequestHeadersTimeout = TimeSpan.FromSeconds(15); });
builder.Services.AddProblemDetails(o => o.CustomizeProblemDetails = context => context.ProblemDetails.Extensions["traceId"] = Activity.Current?.TraceId.ToString() ?? context.HttpContext.TraceIdentifier);
builder.Services.AddOpenApi();
builder.Services.AddRelayAuthentication(builder.Configuration).AddRelayRateLimits();
builder.Services.AddSingleton<Sharding>(); builder.Services.AddSingleton<Observability>(); builder.Services.AddSingleton<Caching>();
builder.Services.AddSingleton<IConnectionMultiplexer>(services =>
{
    var options = ConfigurationOptions.Parse(services.GetRequiredService<IConfiguration>().GetConnectionString("redis") ?? throw new InvalidOperationException("ConnectionStrings:redis is required."));
    options.AbortOnConnectFail = false; options.ConnectTimeout = 1500; options.AsyncTimeout = 1500; options.ConnectRetry = 1;
    return ConnectionMultiplexer.Connect(options);
});
builder.Services.AddSingleton<Jobs>();
builder.Services.AddHostedService(p => p.GetRequiredService<Jobs>());
builder.Services.AddRequestTimeouts(o => o.AddPolicy("api", TimeSpan.FromSeconds(20)));
var origins = builder.Configuration.GetSection("Cors:Origins").Get<string[]>() ?? [];
builder.Services.AddCors(o => o.AddDefaultPolicy(p => { if (origins.Length > 0) p.WithOrigins(origins).WithMethods("GET", "POST", "PATCH").WithHeaders("Content-Type", "Authorization", "Idempotency-Key", "If-Match", "If-None-Match").WithExposedHeaders("ETag", "Retry-After", "X-Trace-Id", "Server-Timing", "Idempotency-Replayed"); }));

var app = builder.Build();
app.Use(async (http, next) =>
{
    var started = Stopwatch.GetTimestamp(); var metrics = http.RequestServices.GetRequiredService<Observability>();
    Interlocked.Increment(ref metrics.Requests);
    http.Response.OnStarting(() =>
    {
        http.Response.Headers["X-Content-Type-Options"] = "nosniff"; http.Response.Headers.CacheControl = "no-store";
        http.Response.Headers["X-Trace-Id"] = Activity.Current?.TraceId.ToString() ?? http.TraceIdentifier;
        http.Response.Headers["Server-Timing"] = $"app;dur={Stopwatch.GetElapsedTime(started).TotalMilliseconds.ToString("F2", System.Globalization.CultureInfo.InvariantCulture)}";
        return Task.CompletedTask;
    });
    try { await next(http); }
    finally
    {
        var elapsed = Stopwatch.GetElapsedTime(started).TotalMilliseconds;
        var route = (http.GetEndpoint() as RouteEndpoint)?.RoutePattern.RawText ?? "unmatched";
        Observability.Duration.Record(elapsed, new KeyValuePair<string, object?>("route", route));
        Observability.RequestCounter.Add(1, new KeyValuePair<string, object?>("status", http.Response.StatusCode));
        app.Logger.LogInformation("HTTP {Method} {Route} {Status} in {ElapsedMs}ms trace={TraceId}", http.Request.Method, route, http.Response.StatusCode, Math.Round(elapsed, 2), Activity.Current?.TraceId.ToString() ?? http.TraceIdentifier);
    }
});
app.UseExceptionHandler(handler => handler.Run(async http =>
{
    var exception = http.Features.Get<IExceptionHandlerFeature>()?.Error;
    var status = exception switch { ApiException api => api.Status, DbUpdateConcurrencyException => 412, BadHttpRequestException bad => bad.StatusCode, OperationCanceledException => 504, _ => 500 };
    var detail = exception switch { ApiException api => api.Message, DbUpdateConcurrencyException => "Someone updated this ticket. Reload the latest version before saving.", BadHttpRequestException => "The request body or parameters are invalid.", OperationCanceledException => "The request took too long. Try again.", _ => "The request could not be completed. Use the trace ID when investigating." };
    await Results.Problem(statusCode: status, detail: detail, extensions: new Dictionary<string, object?> { ["traceId"] = Activity.Current?.TraceId.ToString() ?? http.TraceIdentifier }).ExecuteAsync(http);
}));
app.UseRouting(); app.UseCors(); app.UseAuthentication(); app.UseRateLimiter(); app.UseAuthorization(); app.UseMiddleware<SharedRateLimitMiddleware>(); app.UseRequestTimeouts();
app.MapDemoAuthentication();
var api = app.MapGroup("/api");
api.RequireAuthorization().RequireRateLimiting("api").WithRequestTimeout("api");
api.MapTickets(); Jobs.MapExports(api); app.MapObservability(api);
app.MapOpenApi().RequireAuthorization();
if (app.Configuration.GetValue("Database:Initialize", false)) await Seed.Initialize(app.Services.GetRequiredService<Sharding>(), app.Configuration.GetValue("Demo:Seed", false));
await app.RunAsync();

public partial class Program;
