using System.Text.Json;
using System.Threading.RateLimiting;
using Alafe.Api.Security;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Alafe.Api.Extensions;

public static class RateLimitingExtensions
{
    public static IServiceCollection AddAlafeRateLimiting(this IServiceCollection services)
    {
        services.AddSingleton<LoginAccountRateLimiter>();
        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.OnRejected = (context, ct) => WriteRejectionAsync(context.HttpContext, context.Lease, ct);

            options.AddPolicy("auth-login", context => RateLimitPartition.GetFixedWindowLimiter(
                context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = 10, Window = TimeSpan.FromMinutes(1), QueueLimit = 0, AutoReplenishment = true
                }));
            options.AddPolicy("auth-register", context => RateLimitPartition.GetFixedWindowLimiter(
                context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = 5, Window = TimeSpan.FromMinutes(10), QueueLimit = 0, AutoReplenishment = true
                }));
            options.AddPolicy("auth-refresh", context => RateLimitPartition.GetFixedWindowLimiter(
                context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = 30, Window = TimeSpan.FromMinutes(1), QueueLimit = 0, AutoReplenishment = true
                }));
        });

        return services;
    }

    public static async ValueTask WriteRejectionAsync(HttpContext context, RateLimitLease lease, CancellationToken ct,
        TimeSpan? fallbackRetryAfter = null)
    {
        var retryAfter = lease.TryGetMetadata(MetadataName.RetryAfter, out var estimate) ? estimate : fallbackRetryAfter;
        if (retryAfter is { } delay)
            context.Response.Headers.RetryAfter = Math.Max(1, Math.Ceiling(delay.TotalSeconds)).ToString(System.Globalization.CultureInfo.InvariantCulture);

        var problem = new ProblemDetails
        {
            Status = StatusCodes.Status429TooManyRequests,
            Title = "Demasiadas solicitudes",
            Detail = "Se alcanzó el límite de solicitudes. Inténtalo de nuevo más tarde.",
            Instance = context.Request.Path
        };
        problem.Extensions["code"] = "RATE_LIMITED";
        problem.Extensions["traceId"] = context.TraceIdentifier;
        context.Response.StatusCode = StatusCodes.Status429TooManyRequests;
        context.Response.ContentType = "application/problem+json";
        await JsonSerializer.SerializeAsync(context.Response.Body, problem,
            new JsonSerializerOptions(JsonSerializerDefaults.Web), ct);
    }
}
