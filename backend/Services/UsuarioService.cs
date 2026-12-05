using Alafe.Api.Services.Rules;
using System.Data;
using Alafe.Api.Common;
using Alafe.Api.Data;
using Alafe.Api.Data.Extensions;
using Alafe.Api.DTOs.Usuarios;
using Alafe.Api.Models;
using Alafe.Api.Security;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Alafe.Api.Services;

public sealed class UsuarioService(AlafeDbContext db, ICurrentUserService currentUser,
    IPasswordHasher<Usuario> passwordHasher, IAgendaAccessService agendaAccess, PermissionAccess permissionAccess) : IUsuarioService
{
    public async Task<UsuariosPaginadosDto> GetUsuariosAsync(int pagina, int tamanoPagina, string? busqueda,
        bool? activo, int? rolId, CancellationToken cancellationToken = default)
    {
        var ownerId = OwnerId;
        var ownerUsers = db.Usuarios.AsNoTracking().ForOwner(ownerId);

        var aggregate = await ownerUsers.GroupBy(user => user.PropietarioId)
            .Select(group => new
            {
                Total = group.Count(),
                Activos = group.Sum(user => user.Activo ? 1 : 0)
            })
            .SingleOrDefaultAsync(cancellationToken);
        var totalUsuarios = aggregate?.Total ?? 0;
        var activos = aggregate?.Activos ?? 0;
        var estadisticas = new UsuariosEstadisticasDto(totalUsuarios, activos, totalUsuarios - activos);

        var filteredUsers = ownerUsers;
        var term = busqueda?.Trim();
        if (!string.IsNullOrEmpty(term))
            filteredUsers = filteredUsers.Where(user => user.NombreCompleto.Contains(term) || user.Correo.Contains(term));
        if (activo.HasValue)
            filteredUsers = filteredUsers.Where(user => user.Activo == activo.Value);
        if (rolId.HasValue)
            filteredUsers = filteredUsers.Where(user => user.RolId == rolId.Value);

        var totalItems = await filteredUsers.CountAsync(cancellationToken);
        var totalPaginas = totalItems == 0 ? 0 : (int)Math.Ceiling(totalItems / (double)tamanoPagina);
        if (totalPaginas == 0)
            pagina = 1;
        else if (pagina > totalPaginas)
            pagina = totalPaginas;

        var users = await filteredUsers
            .OrderByDescending(user => user.EsPropietario)
            .ThenBy(user => user.NombreCompleto)
            .ThenBy(user => user.Id)
            .Skip((pagina - 1) * tamanoPagina)
            .Take(tamanoPagina)
            .Include(user => user.Rol)
            .Include(user => user.UsuarioAgendas).ThenInclude(userAgenda => userAgenda.Agenda)
            .AsSplitQuery()
            .ToListAsync(cancellationToken);

        return new UsuariosPaginadosDto(users.Select(ToDto).ToList(), pagina, tamanoPagina, totalItems, totalPaginas,
            pagina > 1, pagina < totalPaginas, estadisticas);
    }

    public async Task<IReadOnlyList<RolAsignableDto>> GetRolesAsignablesAsync(CancellationToken ct = default)
    {
        var ownerId = OwnerId;
        var roles = db.Roles.AsNoTracking().ForOwner(ownerId).Where(role => role.Activo)
            .OrderBy(role => role.Nombre).ThenBy(role => role.Id);
        if (currentUser.EsPropietario)
            return await roles.Select(role => new RolAsignableDto(role.Id, role.Nombre)).ToListAsync(ct);

        var actorPermissions = await PermissionAssignmentPolicy.GetActorPermissionsAsync(db, currentUser, ownerId, ct);
        var candidates = await roles.Select(role => new
        {
            role.Id,
            role.Nombre,
            Permisos = role.RolPermisos.Select(permission => permission.Permiso!.Clave).ToList()
        }).ToListAsync(ct);
        return candidates.Where(role => PermissionAssignmentPolicy.IsSubset(role.Permisos, actorPermissions))
            .Select(role => new RolAsignableDto(role.Id, role.Nombre)).ToList();
    }

    public async Task<UsuarioDto> CreateUsuarioAsync(CrearUsuarioRequest request, CancellationToken cancellationToken = default)
    {
        var ownerId = OwnerId;
        var correo = request.Correo.Trim().ToLowerInvariant();
        var phone = ContactPhoneRules.NormalizeRequired(request.Telefono);
        var phoneCountry = request.TelefonoPaisCodigo.Trim().ToUpperInvariant();
        await db.EnsurePhoneCountryAsync(phoneCountry, cancellationToken);
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
        await db.AcquireRoleMembershipLockAsync(ownerId, tx, cancellationToken);
        await ValidateRoleAsync(ownerId, request.RolId, cancellationToken);
        var agendaIds = await ValidateAgendasAsync(ownerId, request.AgendaIds, [], cancellationToken);
        if (await db.Usuarios.AnyAsync(u => u.Correo == correo, cancellationToken))
            throw new ConflictException("Ya existe un usuario con ese correo.");
        await EnsureUserCapacityAsync(ownerId, cancellationToken);

        var now = DateTime.UtcNow;
        var user = new Usuario
        {
            PropietarioId = ownerId, RolId = request.RolId, NombreCompleto = request.NombreCompleto.Trim(), Correo = correo,
            TelefonoPaisCodigo = phoneCountry, Telefono = phone, EsPropietario = false, Activo = true, TokenVersion = 1,
            TemaVisual = "claro", VistaAgendaDefault = "mes", FechaCreacion = now
        };
        user.PasswordHash = passwordHasher.HashPassword(user, request.Password);
        db.Usuarios.Add(user);
        await db.SaveChangesAsync(cancellationToken);
        db.UsuarioAgendas.AddRange(agendaIds.Select(id => new UsuarioAgenda { UsuarioId = user.Id, AgendaId = id, FechaAsignacion = now }));
        await db.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);
        return await GetUserDtoAsync(ownerId, user.Id, cancellationToken);
    }

    public async Task<UsuarioDto> UpdateUsuarioAsync(int usuarioId, ActualizarUsuarioRequest request, CancellationToken cancellationToken = default)
    {
        var ownerId = OwnerId;
        await using var tx = await db.Database.BeginTransactionAsync(cancellationToken);
        await db.AcquireRoleMembershipLockAsync(ownerId, tx, cancellationToken);
        var user = await LoadUserForMutationAsync(ownerId, usuarioId, tx, cancellationToken);
        await EnsureCanManageUserAsync(ownerId, user, cancellationToken);
        if (user.EsPropietario && (user.RolId != request.RolId || !request.Activo))
            throw new ForbiddenException("No se puede cambiar el rol ni desactivar al titular del espacio de trabajo.");
        var phone = ContactPhoneRules.NormalizeRequired(request.Telefono);
        var phoneCountry = request.TelefonoPaisCodigo.Trim().ToUpperInvariant();
        await db.EnsurePhoneCountryAsync(phoneCountry, cancellationToken);
        await ValidateRoleAsync(ownerId, request.RolId, cancellationToken);
        var existing = await db.UsuarioAgendas.Where(ua => ua.UsuarioId == user.Id && ua.Usuario!.PropietarioId == ownerId).ToListAsync(cancellationToken);
        var current = existing.Select(ua => ua.AgendaId).ToHashSet();
        var desired = await ValidateAgendasAsync(ownerId, request.AgendaIds, current, cancellationToken);

        var becameActive = !user.Activo && request.Activo;
        if (becameActive) await EnsureUserCapacityAsync(ownerId, cancellationToken);
        var roleChanged = user.RolId != request.RolId;
        var activeChanged = user.Activo != request.Activo;
        user.NombreCompleto = request.NombreCompleto.Trim();
        user.TelefonoPaisCodigo = phoneCountry;
        user.Telefono = phone;
        user.RolId = request.RolId;
        user.Activo = request.Activo;
        user.FechaActualizacion = DateTime.UtcNow;
        if (roleChanged || activeChanged)
        {
            user.TokenVersion++;
            await RevokeRefreshTokensAsync(ownerId, user.Id, cancellationToken);
        }

        db.UsuarioAgendas.RemoveRange(existing.Where(ua => !desired.Contains(ua.AgendaId)));
        var now = DateTime.UtcNow;
        db.UsuarioAgendas.AddRange(desired.Except(current)
            .Select(id => new UsuarioAgenda { UsuarioId = user.Id, AgendaId = id, FechaAsignacion = now }));
        await db.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);
        return await GetUserDtoAsync(ownerId, user.Id, cancellationToken);
    }

    public async Task ResetPasswordAsync(int usuarioId, CambiarPasswordUsuarioRequest request, CancellationToken cancellationToken = default)
    {
        var ownerId = OwnerId;
        await using var tx = await db.Database.BeginTransactionAsync(cancellationToken);
        var user = await LoadUserForMutationAsync(ownerId, usuarioId, tx, cancellationToken);
        await EnsureCanManageUserAsync(ownerId, user, cancellationToken);
        user.PasswordHash = passwordHasher.HashPassword(user, request.NuevaPassword);
        user.TokenVersion++;
        user.FechaActualizacion = DateTime.UtcNow;
        await RevokeRefreshTokensAsync(ownerId, user.Id, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);
    }

    private int OwnerId => currentUser.PropietarioId ?? throw new UnauthorizedAccessException("La sesión no contiene un propietario válido.");

    private async Task<Usuario> LoadUserForMutationAsync(int ownerId, int usuarioId, IDbContextTransaction tx, CancellationToken ct)
    {
        var target = db.Usuarios.ForOwner(ownerId).Where(u => u.Id == usuarioId);
        if (!await target.AnyAsync(ct)) throw new KeyNotFoundException("El usuario no existe en este espacio de trabajo.");

        await db.AcquireAuthLockAsync(usuarioId, tx, ct);
        return await target.SingleOrDefaultAsync(ct) ?? throw new KeyNotFoundException("El usuario no existe en este espacio de trabajo.");
    }

    private async Task EnsureUserCapacityAsync(int ownerId, CancellationToken ct)
    {
        var limit = await db.Propietarios.AsNoTracking().Where(p => p.Id == ownerId).Select(p => p.Plan!.LimiteUsuarios).SingleOrDefaultAsync(ct);
        if (limit is null) return;
        var activeCount = await db.Usuarios.ForOwner(ownerId).CountAsync(u => u.Activo, ct);
        if (activeCount >= limit.Value) throw new ArgumentException("Se alcanzó el límite de usuarios activos del plan.");
    }

    private async Task ValidateRoleAsync(int ownerId, int roleId, CancellationToken ct)
    {
        var role = await db.Roles.AsNoTracking().ForOwner(ownerId)
            .Include(candidate => candidate.RolPermisos).ThenInclude(permission => permission.Permiso)
            .SingleOrDefaultAsync(candidate => candidate.Id == roleId && candidate.Activo, ct);
        if (role is null)
            throw new ArgumentException("El rol seleccionado no pertenece a este espacio de trabajo o no está activo.");
        var rolePermissions = role.RolPermisos
            .Where(permission => permission.Permiso is not null)
            .Select(permission => permission.Permiso!.Clave)
            .ToArray();

        if (currentUser.EsPropietario) return;

        var actorPermissions = await PermissionAssignmentPolicy.GetActorPermissionsAsync(db, currentUser, ownerId, ct);
        if (!PermissionAssignmentPolicy.IsSubset(rolePermissions, actorPermissions))
            throw new ForbiddenException("No puedes asignar un rol con permisos que no tienes.");
    }

    private async Task EnsureCanManageUserAsync(int ownerId, Usuario target, CancellationToken ct)
    {
        if (currentUser.EsPropietario) return;
        if (target.EsPropietario)
            throw new ForbiddenException("Solo el titular puede modificar su propia cuenta.");

        // Comprobar el rol actual también impide degradar o desactivar cuentas superiores.
        var actorPermissions = await PermissionAssignmentPolicy.GetActorPermissionsAsync(db, currentUser, ownerId, ct);
        var targetPermissions = await db.Roles.AsNoTracking().ForOwner(ownerId)
            .Where(role => role.Id == target.RolId)
            .SelectMany(role => role.RolPermisos)
            .Select(permission => permission.Permiso!.Clave).ToListAsync(ct);
        if (!PermissionAssignmentPolicy.IsSubset(targetPermissions, actorPermissions))
            throw new ForbiddenException("No puedes administrar un usuario con permisos que no tienes.");
    }

    private async Task<HashSet<int>> ValidateAgendasAsync(int ownerId, IReadOnlyList<int>? requestedIds, HashSet<int> existingIds, CancellationToken ct)
    {
        var ids = requestedIds ?? [];
        var relevantIds = ids.Concat(existingIds).Distinct().ToArray();
        if (relevantIds.Length == 0) return [];

        var canDelegateAll = await permissionAccess.HasAsync("agendas.administrar", ct);
        var eligibleAgendas = canDelegateAll
            ? db.Agendas.ForOwner(ownerId).Where(a => a.Activo)
            : agendaAccess.QueryAccessibleAgendas();
        var delegableIds = await eligibleAgendas.Where(a => relevantIds.Contains(a.Id)).Select(a => a.Id).ToHashSetAsync(ct);
        return AgendaDelegation.Resolve(ids, existingIds, delegableIds, preserveOutsideScope: !canDelegateAll);
    }

    private async Task RevokeRefreshTokensAsync(int ownerId, int userId, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var tokens = await db.RefreshTokens.Where(t => t.UsuarioId == userId && t.Usuario != null &&
            t.Usuario.PropietarioId == ownerId && t.RevocadoEn == null).ToListAsync(ct);
        foreach (var token in tokens) token.RevocadoEn = now;
    }

    private async Task<UsuarioDto> GetUserDtoAsync(int ownerId, int userId, CancellationToken ct)
    {
        var user = await db.Usuarios.AsNoTracking().ForOwner(ownerId).Where(u => u.Id == userId)
            .Include(u => u.Rol).Include(u => u.UsuarioAgendas).ThenInclude(ua => ua.Agenda).SingleAsync(ct);
        return ToDto(user);
    }

    private static UsuarioDto ToDto(Usuario user) => new(user.Id, user.NombreCompleto, user.Correo,
        user.TelefonoPaisCodigo, user.Telefono, user.EsPropietario, user.Activo, user.RolId, user.Rol?.Nombre ?? "",
        user.UltimoAcceso, user.UsuarioAgendas.Where(ua => ua.Agenda is not null)
            .Select(ua => new AgendaResumenDto(ua.Agenda!.Id, ua.Agenda.Nombre)).OrderBy(a => a.Nombre).ToArray());

}
