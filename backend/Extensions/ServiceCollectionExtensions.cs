using Alafe.Api.Data;
using Alafe.Api.Data.Seed;
using Alafe.Api.Models;
using Alafe.Api.Security;
using Alafe.Api.Services;
using Alafe.Api.Services.Queries;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Alafe.Api.Extensions;

public static class ServiceCollectionExtensions
{
    public static IServiceCollection AddAlafeApplicationServices(this IServiceCollection services, IConfiguration config)
    {
        var connectionString = config.GetConnectionString("DefaultConnection");
        if (string.IsNullOrWhiteSpace(connectionString))
            throw new InvalidOperationException("Falta la configuración 'ConnectionStrings:DefaultConnection'.");

        services.AddDbContext<AlafeDbContext>(options =>
            options.UseSqlServer(connectionString));
        services.AddScoped<IPasswordHasher<Usuario>, PasswordHasher<Usuario>>();
        services.AddScoped<DatabaseSeeder>();
        services.Configure<JwtOptions>(config.GetSection(JwtOptions.SectionName));
        services.AddHttpContextAccessor();
        services.AddScoped<ICurrentUserService, CurrentUserService>();
        services.AddScoped<IAgendaAccessService, AgendaAccessService>();
        services.AddScoped<IJwtTokenService, JwtTokenService>();
        services.AddScoped<IAuthService, AuthService>();
        services.AddScoped<ICatalogoService, CatalogoService>();
        services.AddScoped<IRolService, RolService>();
        services.AddScoped<IUsuarioService, UsuarioService>();
        services.AddScoped<ClientActivityQuery>();
        services.AddScoped<IClienteService, ClienteService>();
        services.AddScoped<IConfiguracionService, ConfiguracionService>();
        services.AddScoped<IAgendaAdministrationService, AgendaAdministrationService>();
        services.AddSingleton<EventoTimeZoneHelper>();
        services.AddScoped<IEventoService, EventoService>();
        services.AddScoped<IMovimientoService, MovimientoService>();
        services.AddSingleton<IAuthorizationPolicyProvider, PermissionPolicyProvider>();
        services.AddScoped<PermissionAccess>();
        services.AddScoped<IAuthorizationHandler, PermissionAuthorizationHandler>();

        return services;
    }
}
