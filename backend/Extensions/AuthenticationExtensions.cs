using System.Text;
using Alafe.Api.Data;
using Alafe.Api.Security;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

namespace Alafe.Api.Extensions;

public static class AuthenticationExtensions
{
    public static IServiceCollection AddAlafeJwtAuthentication(this IServiceCollection services, IConfiguration config, IHostEnvironment environment)
    {
        var jwtSection = config.GetSection("Jwt");
        var jwtKey = jwtSection["Key"];
        if (string.IsNullOrWhiteSpace(jwtKey))
            throw new InvalidOperationException("Falta la configuración 'Jwt:Key'.");

        var jwtKeyBytes = Encoding.UTF8.GetBytes(jwtKey);
        if (jwtKeyBytes.Length < 32)
            throw new InvalidOperationException("La configuración 'Jwt:Key' debe tener al menos 32 bytes UTF-8.");
        if (!environment.IsEnvironment("UnitTest") && IsWeakSigningKey(jwtKey))
            throw new InvalidOperationException("Configura 'Jwt__Key' con una clave aleatoria exclusiva del entorno.");
        var jwtIssuer = jwtSection["Issuer"] ?? throw new InvalidOperationException("Falta la configuración 'Jwt:Issuer'.");
        var jwtAudience = jwtSection["Audience"] ?? throw new InvalidOperationException("Falta la configuración 'Jwt:Audience'.");

        services
            .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
            .AddJwtBearer(options =>
            {
                options.MapInboundClaims = false;
                options.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidateIssuer = true,
                    ValidIssuer = jwtIssuer,
                    ValidateAudience = true,
                    ValidAudience = jwtAudience,
                    ValidateIssuerSigningKey = true,
                    IssuerSigningKey = new SymmetricSecurityKey(jwtKeyBytes),
                    ValidAlgorithms = [SecurityAlgorithms.HmacSha256],
                    ValidateLifetime = true,
                    ClockSkew = TimeSpan.FromSeconds(30)
                };
                options.Events = new JwtBearerEvents
                {
                    OnTokenValidated = async context =>
                    {
                        var principal = context.Principal;
                        var subject = principal?.FindFirst("sub")?.Value;
                        var versionClaim = principal?.FindFirst("tv")?.Value;
                        if (!int.TryParse(subject, out var userId) || !int.TryParse(versionClaim, out var tokenVersion))
                        {
                            context.Fail("Sesión inválida o revocada.");
                            return;
                        }

                        var db = context.HttpContext.RequestServices.GetRequiredService<AlafeDbContext>();
                        var verifiedContext = await db.Usuarios.AsNoTracking()
                            .Where(SessionEligibility.Predicate)
                            .Where(u => u.Id == userId && u.TokenVersion == tokenVersion)
                            .Select(u => new AuthenticatedUserContext(u.Id, u.PropietarioId, u.RolId, u.EsPropietario, u.TokenVersion, u.Correo))
                            .SingleOrDefaultAsync();
                        if (verifiedContext is null)
                        {
                            context.Fail("Sesión inválida o revocada.");
                            return;
                        }
                        context.HttpContext.Items[AuthenticatedUserContext.HttpContextItemKey] = verifiedContext;
                    }
                };
            });

        services.AddAuthorization();
        return services;
    }

    private static bool IsWeakSigningKey(string key)
    {
        var normalized = string.Concat(key.Where(char.IsLetterOrDigit)).ToUpperInvariant();
        string[] placeholders = ["CHANGEME", "REPLACE", "REEMPLAZ", "EXAMPLE", "TUCLAVE", "CAMBIAME", "YOURKEY", "SECRET", "SECRETO", "PASSWORD", "PLACEHOLDER"];
        if (normalized.Distinct().Count() < 8 || placeholders.Any(normalized.Contains)) return true;

        for (var period = 2; period <= normalized.Length / 2; period++)
        {
            if (Enumerable.Range(period, normalized.Length - period).All(i => normalized[i] == normalized[i % period]))
                return true;
        }

        return normalized.Zip(normalized.Skip(1), (a, b) => b - a).Distinct().Count() == 1;
    }
}
