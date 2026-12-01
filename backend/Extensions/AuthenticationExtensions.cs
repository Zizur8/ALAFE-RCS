using System.Text;
using Alafe.Api.Data;
using Alafe.Api.Security;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

namespace Alafe.Api.Extensions;

public static class AuthenticationExtensions
{
    public static IServiceCollection AddAlafeJwtAuthentication(this IServiceCollection services, IConfiguration config)
    {
        var jwtSection = config.GetSection("Jwt");
        var jwtKey = jwtSection["Key"];
        if (string.IsNullOrWhiteSpace(jwtKey))
            throw new InvalidOperationException("Falta la configuración 'Jwt:Key'.");

        var jwtKeyBytes = Encoding.UTF8.GetBytes(jwtKey);
        if (jwtKeyBytes.Length < 32)
            throw new InvalidOperationException("La configuración 'Jwt:Key' debe tener al menos 32 bytes UTF-8.");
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
}
