using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Alafe.Api.Data;

namespace Alafe.Api.Security;

[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = true, Inherited = true)]
public sealed class RequirePermissionAttribute(string permission) : AuthorizeAttribute($"Permission:{permission}");

public sealed class RequireAnyPermissionAttribute(params string[] permissions) : AuthorizeAttribute($"Permission:{string.Join('|', permissions)}");

public sealed record PermissionRequirement(string[] Permissions) : IAuthorizationRequirement;

public sealed class PermissionPolicyProvider : IAuthorizationPolicyProvider
{
    private const string Prefix = "Permission:";
    private readonly DefaultAuthorizationPolicyProvider _fallback;
    public PermissionPolicyProvider(Microsoft.Extensions.Options.IOptions<AuthorizationOptions> options) => _fallback = new(options);
    public Task<AuthorizationPolicy> GetDefaultPolicyAsync() => _fallback.GetDefaultPolicyAsync();
    public Task<AuthorizationPolicy?> GetFallbackPolicyAsync() => _fallback.GetFallbackPolicyAsync();
    public Task<AuthorizationPolicy?> GetPolicyAsync(string policyName)
    {
        if (!policyName.StartsWith(Prefix, StringComparison.Ordinal)) return _fallback.GetPolicyAsync(policyName);
        var permissions = policyName[Prefix.Length..].Split('|');
        var policy = new AuthorizationPolicyBuilder().RequireAuthenticatedUser().AddRequirements(new PermissionRequirement(permissions)).Build();
        return Task.FromResult<AuthorizationPolicy?>(policy);
    }
}

public sealed class PermissionAuthorizationHandler(PermissionAccess permissionAccess)
    : AuthorizationHandler<PermissionRequirement>
{
    protected override async Task HandleRequirementAsync(AuthorizationHandlerContext context, PermissionRequirement requirement)
    {
        if (await permissionAccess.HasAnyAsync(requirement.Permissions)) context.Succeed(requirement);
    }
}

public sealed class PermissionAccess(AlafeDbContext db, ICurrentUserService currentUser)
{
    public Task<bool> HasAsync(string permission, CancellationToken ct) => HasAnyAsync([permission], ct);

    internal async Task<bool> HasAnyAsync(string[] permissions, CancellationToken ct = default)
    {
        if (!currentUser.IsAuthenticated || currentUser.UsuarioId is null || currentUser.PropietarioId is null || currentUser.RolId is null) return false;
        if (currentUser.EsPropietario) return true;

        return await db.Roles.AsNoTracking()
            .Where(r => r.Id == currentUser.RolId && r.PropietarioId == currentUser.PropietarioId && r.Activo)
            .SelectMany(r => r.RolPermisos)
            .AnyAsync(rp => rp.Permiso != null && permissions.Contains(rp.Permiso.Clave), ct);
    }
}
