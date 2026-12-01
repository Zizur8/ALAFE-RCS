using Alafe.Api.Data;
using Alafe.Api.Data.Extensions;
using Alafe.Api.Security;
using Microsoft.EntityFrameworkCore;

namespace Alafe.Api.Services.Rules;

internal static class PermissionAssignmentPolicy
{
    internal static async Task<HashSet<string>> GetActorPermissionsAsync(AlafeDbContext db, ICurrentUserService currentUser, int ownerId, CancellationToken ct)
    {
        var roleId = currentUser.RolId ?? throw new UnauthorizedAccessException("La sesión no contiene un rol válido.");
        return await db.Roles.AsNoTracking().ForOwner(ownerId)
            .Where(role => role.Id == roleId && role.Activo)
            .SelectMany(role => role.RolPermisos)
            .Select(permission => permission.Permiso!.Clave)
            .ToHashSetAsync(ct);
    }

    internal static bool IsSubset(IEnumerable<string> permissions, HashSet<string> actorPermissions) =>
        permissions.All(actorPermissions.Contains);
}
