using System.Net;

namespace Alafe.Api.Extensions;

public static class CorsExtensions
{
    public const string PolicyName = "AlafeCors";

    public static IServiceCollection AddAlafeCors(this IServiceCollection services, IConfiguration config, IWebHostEnvironment env)
    {
        var configuredOrigins = config.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
        var allowedOrigins = configuredOrigins
            .Concat(env.IsDevelopment() ? ["http://localhost:5173", "http://127.0.0.1:5173"] : [])
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToArray();

        services.AddCors(options =>
        {
            options.AddPolicy(PolicyName, policy =>
            {
                policy.WithOrigins(allowedOrigins);
                if (env.IsDevelopment())
                {
                    policy.SetIsOriginAllowed(origin =>
                        allowedOrigins.Contains(origin, StringComparer.OrdinalIgnoreCase)
                        || IsLocalhostOrigin(origin)
                        || IsPrivateLanViteOrigin(origin));
                }
                policy.AllowAnyHeader().AllowAnyMethod().AllowCredentials();
            });
        });

        return services;
    }

    private static bool IsLocalhostOrigin(string origin) =>
        Uri.TryCreate(origin, UriKind.Absolute, out var uri)
        && uri.Scheme == Uri.UriSchemeHttp
        && uri.Port > 0
        && (string.Equals(uri.Host, "localhost", StringComparison.OrdinalIgnoreCase)
            || IPAddress.TryParse(uri.Host, out var address)
            && IPAddress.IsLoopback(address));

    private static bool IsPrivateLanViteOrigin(string origin)
    {
        if (!Uri.TryCreate(origin, UriKind.Absolute, out var uri) || uri.Scheme != "http"
            || uri.Port != 5173 || !IPAddress.TryParse(uri.Host, out var address)
            || address.AddressFamily != System.Net.Sockets.AddressFamily.InterNetwork)
            return false;

        var bytes = address.GetAddressBytes();
        return bytes[0] == 192 && bytes[1] == 168
            || bytes[0] == 10
            || bytes[0] == 172 && bytes[1] is >= 16 and <= 31;
    }
}
