using Alafe.Api.Data;
using Alafe.Api.Data.Extensions;
using Alafe.Api.Services;
using Microsoft.EntityFrameworkCore.Storage;

namespace Alafe.Api.Security;

internal static class AuthSessionLock
{
    internal static Task AcquireAuthLockAsync(this AlafeDbContext db, int usuarioId, IDbContextTransaction tx, CancellationToken ct) =>
        AcquireAsync(db, tx, $"auth_refresh:{usuarioId}", ct);

    internal static Task AcquireRoleMembershipLockAsync(this AlafeDbContext db, int ownerId, IDbContextTransaction tx, CancellationToken ct) =>
        AcquireAsync(db, tx, $"auth_role_membership:{ownerId}", ct);

    private static async Task AcquireAsync(AlafeDbContext db, IDbContextTransaction tx, string resource, CancellationToken ct)
    {
        var result = await db.Database.AcquireExclusiveAppLockAsync(tx, resource, 5000, ct);
        if (result < 0) throw new ServiceUnavailableException("La sesión está ocupada. Vuelve a intentar.", "AUTH_REFRESH_OCUPADO");
    }
}
