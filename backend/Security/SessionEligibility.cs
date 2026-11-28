using System.Linq.Expressions;
using Alafe.Api.Models;

namespace Alafe.Api.Security;

/// <summary>
/// The single source of truth for whether an account may establish or continue a session.
/// </summary>
public static class SessionEligibility
{
    private static readonly Expression<Func<Usuario, bool>> EligibleExpression = user =>
        user.Activo &&
        user.Propietario != null && user.Propietario.Activo &&
        (user.Propietario.EstadoSuscripcion == "Activa" || user.Propietario.EstadoSuscripcion == "Prueba") &&
        user.Rol != null && user.Rol.Activo;

    private static readonly Func<Usuario, bool> IsEligibleCompiled = EligibleExpression.Compile();

    public static Expression<Func<Usuario, bool>> Predicate => EligibleExpression;

    public static bool IsEligible(Usuario? user) => user is not null && IsEligibleCompiled(user);
}
