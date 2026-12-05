using Alafe.Api.Services.Rules;
using System.Data;
using Alafe.Api.Data;
using Alafe.Api.DTOs.Auth;
using Alafe.Api.Models;
using Alafe.Api.Security;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Alafe.Api.Services;

public sealed class AuthService(AlafeDbContext db, IPasswordHasher<Usuario> passwordHasher,
    IJwtTokenService jwt, IOptions<JwtOptions> jwtOptions, IAgendaAccessService agendaAccess) : IAuthService
{
    private static readonly TimeSpan ConcurrentRotationGraceWindow = TimeSpan.FromSeconds(10);
    internal static readonly string[] ReceptionistPermissions =
        ["eventos.consultar", "eventos.crear", "eventos.editar", "clientes.consultar", "clientes.gestionar", MovementPermissions.Read, MovementPermissions.Record];
    private readonly JwtOptions _jwtOptions = jwtOptions.Value;

    public async Task<AuthSessionResult> RegisterOwnerAsync(RegisterOwnerRequest request, string? ip, string? userAgent, CancellationToken ct = default)
    {
        var correo = request.Correo.Trim().ToLowerInvariant();
        if (await db.Usuarios.AnyAsync(u => u.Correo == correo, ct)) throw new ConflictException("Ya existe una cuenta con ese correo.");

        var plan = await db.Planes.AsNoTracking().SingleOrDefaultAsync(x => x.Id == request.PlanId, ct)
            ?? throw new KeyNotFoundException("El plan solicitado no existe.");
        if (!plan.Activo) throw new ArgumentException("El plan solicitado no está activo.");
        var paisCodigo = request.PaisCodigo.Trim().ToUpperInvariant();
        var pais = await db.Paises.AsNoTracking().SingleOrDefaultAsync(x => x.Codigo == paisCodigo, ct)
            ?? throw new KeyNotFoundException("El país solicitado no existe.");
        if (!pais.Activo) throw new ArgumentException("El país solicitado no está activo.");
        var telefonoPaisCodigo = request.TelefonoPaisCodigo.Trim().ToUpperInvariant();
        var telefonoPais = await db.Paises.AsNoTracking().SingleOrDefaultAsync(x => x.Codigo == telefonoPaisCodigo, ct)
            ?? throw new KeyNotFoundException("El país del teléfono no existe.");
        if (!telefonoPais.Activo) throw new ArgumentException("El país del teléfono no está activo.");
        var telefono = ContactPhoneRules.NormalizeRequired(request.Telefono);

        var zona = string.IsNullOrWhiteSpace(request.ZonaHoraria) ? "America/Matamoros" : request.ZonaHoraria.Trim();
        if (!string.IsNullOrWhiteSpace(request.ZonaHoraria) && !TimeZoneInfo.TryFindSystemTimeZoneById(zona, out _))
            throw new ArgumentException("La zona horaria indicada no es válida.");
        var monedaCodigo = string.IsNullOrWhiteSpace(request.MonedaCodigo) ? pais.MonedaDefaultCodigo : request.MonedaCodigo.Trim().ToUpperInvariant();
        var monedaValida = await db.Monedas.AnyAsync(x => x.Codigo == monedaCodigo && x.Activo && x.HabilitadaEnAgenda, ct);
        if (!monedaValida) throw new ArgumentException("La moneda seleccionada no está habilitada para agendas.");

        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        if (await db.Usuarios.AnyAsync(u => u.Correo == correo, ct)) throw new ConflictException("Ya existe una cuenta con ese correo.");
        var now = DateTime.UtcNow;
        var owner = new Propietario { PlanId = plan.Id, NombreEspacioTrabajo = request.NombreEspacioTrabajo.Trim(), CorreoTitular = correo,
            PaisCodigo = paisCodigo, TelefonoPaisCodigo = telefonoPaisCodigo, TelefonoContacto = telefono, EstadoSuscripcion = "Activa",
            FechaInicioSuscripcion = now, Activo = true, FechaCreacion = now };
        db.Propietarios.Add(owner);
        await db.SaveChangesAsync(ct);
        db.ConfiguracionesPropietario.Add(new ConfiguracionPropietario
        {
            PropietarioId = owner.Id,
            MonedaPredeterminadaCodigo = monedaCodigo,
            FormatoFecha = "DD/MM/YYYY",
            MostrarFinesDeSemanaPrimero = false,
            FechaActualizacion = now
        });

        var admin = new Rol { PropietarioId = owner.Id, Nombre = "Administrador", Descripcion = "Control total del espacio de trabajo.", EsSistema = true, Activo = true, FechaCreacion = now };
        var receptionist = new Rol { PropietarioId = owner.Id, Nombre = "Recepcionista", Descripcion = "Operación diaria de eventos y clientes.", EsSistema = true, Activo = true, FechaCreacion = now };
        db.Roles.AddRange(admin, receptionist);
        await db.SaveChangesAsync(ct);
        var permissions = await db.Permisos.ToDictionaryAsync(p => p.Clave, ct);
        db.RolPermisos.AddRange(permissions.Values.Select(p => new RolPermiso { RolId = admin.Id, PermisoId = p.Id }));
        foreach (var key in ReceptionistPermissions)
        {
            if (!permissions.TryGetValue(key, out var permission)) throw new InvalidOperationException($"Falta el permiso de sistema '{key}'.");
            db.RolPermisos.Add(new RolPermiso { RolId = receptionist.Id, PermisoId = permission.Id });
        }
        var user = new Usuario { PropietarioId = owner.Id, RolId = admin.Id, NombreCompleto = request.NombreCompleto.Trim(), Correo = correo,
            TelefonoPaisCodigo = telefonoPaisCodigo, Telefono = telefono, EsPropietario = true, TokenVersion = 1, Activo = true,
            TemaVisual = "claro", VistaAgendaDefault = "mes", FechaCreacion = now };
        user.PasswordHash = passwordHasher.HashPassword(user, request.Password);
        db.Usuarios.Add(user);
        await db.SaveChangesAsync(ct);
        var nombreAgenda = request.NombreAgenda.Trim();
        var agenda = new Agenda { PropietarioId = owner.Id, Nombre = nombreAgenda, NombreComercial = nombreAgenda, MonedaCodigo = monedaCodigo,
            ZonaHoraria = zona, NombreEventoDefault = string.IsNullOrWhiteSpace(request.NombreEventoDefault) ? "Evento" : request.NombreEventoDefault.Trim(),
            Activo = true, FechaCreacion = now };
        agenda.HorariosDefault = AgendaHorarioDefault.CrearDefaults(agenda);
        db.Agendas.Add(agenda);
        await db.SaveChangesAsync(ct);
        var response = await CreateSessionAsync(user, false, ip, userAgent, ct);
        await tx.CommitAsync(ct);
        return response;
    }

    public async Task<AuthSessionResult> LoginAsync(LoginRequest request, string? ip, string? userAgent, CancellationToken ct = default)
    {
        var correo = request.Correo.Trim().ToLowerInvariant();
        var usuarioId = await db.Usuarios.AsNoTracking().Where(u => u.Correo == correo)
            .Select(u => (int?)u.Id).SingleOrDefaultAsync(ct)
            ?? throw new UnauthorizedAccessException("Correo o contraseña incorrectos.");

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.AcquireAuthLockAsync(usuarioId, tx, ct);
        var user = await db.Usuarios.Include(u => u.Propietario).Include(u => u.Rol)
            .SingleOrDefaultAsync(u => u.Id == usuarioId && u.Correo == correo, ct);
        var valid = user is not null && passwordHasher.VerifyHashedPassword(user, user.PasswordHash, request.Password) != PasswordVerificationResult.Failed;
        if (user is null || !valid || !SessionEligibility.IsEligible(user))
            throw new UnauthorizedAccessException("Correo o contraseña incorrectos.");
        user.UltimoAcceso = DateTime.UtcNow;
        var session = await CreateSessionAsync(user, request.Recordarme, ip, userAgent, ct);
        await tx.CommitAsync(ct);
        return session;
    }

    public async Task<AuthSessionResult> RefreshAsync(string presentedRefreshToken, string? ip, string? userAgent, CancellationToken ct = default)
    {
        var hash = jwt.ComputeHash(presentedRefreshToken);
        var normalizedUserAgent = Truncate(userAgent, 256);
        var usuarioId = await db.RefreshTokens.AsNoTracking()
            .Where(token => token.TokenHash == hash)
            .Select(token => (int?)token.UsuarioId)
            .SingleOrDefaultAsync(ct)
            ?? throw new UnauthorizedAccessException("La sesión no es válida.");

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.AcquireAuthLockAsync(usuarioId, tx, ct);
        var stored = await db.RefreshTokens.AsNoTracking()
            .Include(token => token.Usuario).ThenInclude(user => user!.Propietario)
            .Include(token => token.Usuario).ThenInclude(user => user!.Rol)
            .SingleOrDefaultAsync(token => token.TokenHash == hash, ct);
        if (stored is null)
        {
            await tx.RollbackAsync(ct);
            throw new UnauthorizedAccessException("La sesión no es válida.");
        }
        var now = DateTime.UtcNow;
        var currentUser = stored.Usuario;
        if (!stored.MatchesVersion(currentUser))
        {
            await db.RefreshTokens.Where(token => token.Id == stored.Id && token.RevocadoEn == null)
                .ExecuteUpdateAsync(updates => updates.SetProperty(token => token.RevocadoEn, now), ct);
            await tx.CommitAsync(ct);
            throw new UnauthorizedAccessException("La sesión no es válida.");
        }
        if (stored.RevocadoEn is not null)
        {
            if (!string.IsNullOrWhiteSpace(stored.ReemplazadoPorTokenHash)
                && now - stored.RevocadoEn.Value <= ConcurrentRotationGraceWindow
                && stored.RevocadoEn.Value <= now.AddSeconds(1)
                && SessionEligibility.IsEligible(stored.Usuario))
            {
                var successor = await db.RefreshTokens.AsNoTracking().SingleOrDefaultAsync(token =>
                    token.TokenHash == stored.ReemplazadoPorTokenHash && token.UsuarioId == stored.UsuarioId
                    && token.RevocadoEn == null && token.ExpiraEn > now, ct);
                if (successor is not null && string.Equals(normalizedUserAgent ?? "", successor.UserAgent ?? "", StringComparison.Ordinal))
                {
                    await tx.RollbackAsync(ct);
                    throw new ConflictException("La sesión ya fue renovada por otra pestaña. Reintenta la solicitud.", "REFRESH_CONCURRENT_ROTATION");
                }
            }

            await db.Usuarios.Where(user => user.Id == stored.UsuarioId)
                .ExecuteUpdateAsync(updates => updates.SetProperty(user => user.TokenVersion, user => user.TokenVersion + 1), ct);
            await db.RefreshTokens.Where(token => token.UsuarioId == stored.UsuarioId && token.RevocadoEn == null)
                .ExecuteUpdateAsync(updates => updates.SetProperty(token => token.RevocadoEn, now), ct);
            await tx.CommitAsync(ct);
            throw new UnauthorizedAccessException("La sesión no es válida.");
        }
        if (stored.ExpiraEn <= now || !SessionEligibility.IsEligible(currentUser))
        {
            await tx.RollbackAsync(ct);
            throw new UnauthorizedAccessException("La sesión no es válida.");
        }

        var refreshToken = jwt.GenerateRefreshToken();
        var refreshTokenHash = jwt.ComputeHash(refreshToken);
        var refreshExpires = DateTimeOffset.UtcNow.AddDays(stored.Recordarme
            ? _jwtOptions.RefreshTokenRememberMeDays
            : _jwtOptions.RefreshTokenDays);
        var (accessToken, accessExpires) = jwt.GenerateAccessToken(currentUser!);

        var consumed = await db.RefreshTokens
            .Where(token => token.Id == stored.Id && token.RevocadoEn == null && token.ExpiraEn > now)
            .ExecuteUpdateAsync(updates => updates.SetProperty(token => token.RevocadoEn, now)
                .SetProperty(token => token.ReemplazadoPorTokenHash, refreshTokenHash), ct);
        if (consumed != 1)
        {
            await tx.RollbackAsync(ct);
            throw new UnauthorizedAccessException("La sesión no es válida.");
        }

        db.RefreshTokens.Add(new RefreshToken
        {
            UsuarioId = currentUser!.Id,
            TokenVersion = currentUser.TokenVersion,
            TokenHash = refreshTokenHash,
            Recordarme = stored.Recordarme,
            ExpiraEn = refreshExpires.UtcDateTime,
            CreadoEn = now,
            IpCreacion = Truncate(ip, 45),
            UserAgent = normalizedUserAgent
        });
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return new AuthSessionResult(accessToken, accessExpires, refreshToken, refreshExpires);
    }

    public async Task LogoutAsync(int usuarioId, string? refreshToken, LogoutRequest request, CancellationToken ct = default)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.AcquireAuthLockAsync(usuarioId, tx, ct);
        var user = await db.Usuarios.SingleOrDefaultAsync(u => u.Id == usuarioId, ct) ?? throw new KeyNotFoundException("El usuario no existe.");
        var now = DateTime.UtcNow;
        if (request.CerrarTodasLasSesiones)
        {
            user.TokenVersion++;
            var active = await db.RefreshTokens.Where(t => t.UsuarioId == usuarioId && t.RevocadoEn == null).ToListAsync(ct);
            foreach (var token in active) token.RevocadoEn = now;
        }
        else if (!string.IsNullOrWhiteSpace(refreshToken))
        {
            var token = await FindActiveRefreshInFamilyAsync(user, jwt.ComputeHash(refreshToken), ct);
            if (token is not null) token.RevocadoEn = now;
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    private async Task<RefreshToken?> FindActiveRefreshInFamilyAsync(Usuario user, string hash, CancellationToken ct)
    {
        var tokens = db.RefreshTokens.Where(t => t.UsuarioId == user.Id && t.TokenVersion == user.TokenVersion);
        var visited = new HashSet<string>(StringComparer.Ordinal);
        string? nextHash = hash;
        while (nextHash is not null && visited.Add(nextHash))
        {
            var token = await tokens.SingleOrDefaultAsync(t => t.TokenHash == nextHash, ct);
            if (token is null || token.RevocadoEn is null) return token;
            nextHash = token.ReemplazadoPorTokenHash;
        }

        return null;
    }

    public async Task<MeResponse> GetMeAsync(int usuarioId, CancellationToken ct = default)
    {
        var user = await db.Usuarios.AsNoTracking().Include(u => u.Rol).Include(u => u.Propietario).ThenInclude(p => p!.Plan)
            .SingleOrDefaultAsync(u => u.Id == usuarioId, ct) ?? throw new KeyNotFoundException("El usuario no existe.");
        if (user.Propietario is null || user.Rol is null || user.Propietario.Plan is null) throw new KeyNotFoundException("No se encontró el espacio de trabajo asociado.");
        var permissions = await db.Roles.AsNoTracking().Where(r => r.Id == user.RolId && r.PropietarioId == user.PropietarioId && r.Activo)
            .SelectMany(r => r.RolPermisos).Select(rp => rp.Permiso!.Clave).Distinct().OrderBy(x => x).ToListAsync(ct);
        var agendas = await agendaAccess.QueryAccessibleAgendas(usuarioId).AsNoTracking().OrderBy(a => a.Nombre)
            .Select(a => new MeAgendaResponse(a.Id, a.Nombre, a.MonedaCodigo, a.ZonaHoraria, a.NombreEventoDefault)).ToListAsync(ct);
        var owner = user.Propietario;
        var plan = owner.Plan;
        return new MeResponse(user.NombreCompleto, user.TemaVisual, user.VistaAgendaDefault, user.Rol.Nombre, user.EsPropietario,
            permissions, new MePlanResponse(plan.Nombre, plan.IncluyeMovimientos, plan.IncluyeReportes, plan.IncluyeInventario,
                plan.LimiteAgendas), agendas);
    }

    private async Task<AuthSessionResult> CreateSessionAsync(Usuario user, bool rememberMe, string? ip, string? userAgent, CancellationToken ct)
    {
        var (accessToken, accessExpires) = jwt.GenerateAccessToken(user);
        var refreshToken = jwt.GenerateRefreshToken();
        var days = rememberMe ? _jwtOptions.RefreshTokenRememberMeDays : _jwtOptions.RefreshTokenDays;
        var refreshExpires = DateTimeOffset.UtcNow.AddDays(days);
        db.RefreshTokens.Add(new RefreshToken { UsuarioId = user.Id, TokenVersion = user.TokenVersion, TokenHash = jwt.ComputeHash(refreshToken), Recordarme = rememberMe,
            ExpiraEn = refreshExpires.UtcDateTime, CreadoEn = DateTime.UtcNow, IpCreacion = Truncate(ip, 45), UserAgent = Truncate(userAgent, 256) });
        await db.SaveChangesAsync(ct);
        return new AuthSessionResult(accessToken, accessExpires, refreshToken, refreshExpires);
    }

    private static string? Truncate(string? value, int length) => value is null || value.Length <= length ? value : value[..length];
}
