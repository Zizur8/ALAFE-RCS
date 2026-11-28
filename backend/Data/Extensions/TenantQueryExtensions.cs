using Alafe.Api.Models;

namespace Alafe.Api.Data.Extensions;

/// <summary>
/// Adds an explicit tenant predicate to queries over tenant-owned entities.
/// </summary>
public static class TenantQueryExtensions
{
    public static IQueryable<Agenda> ForOwner(this IQueryable<Agenda> query, int propietarioId) =>
        query.Where(entity => entity.PropietarioId == propietarioId);

    public static IQueryable<Evento> ForOwner(this IQueryable<Evento> query, int propietarioId) =>
        query.Where(entity => entity.PropietarioId == propietarioId);

    public static IQueryable<Cliente> ForOwner(this IQueryable<Cliente> query, int propietarioId) =>
        query.Where(entity => entity.PropietarioId == propietarioId);

    public static IQueryable<EtiquetaCliente> ForOwner(this IQueryable<EtiquetaCliente> query, int propietarioId) =>
        query.Where(entity => entity.PropietarioId == propietarioId);

    public static IQueryable<Rol> ForOwner(this IQueryable<Rol> query, int propietarioId) =>
        query.Where(entity => entity.PropietarioId == propietarioId);

    public static IQueryable<Usuario> ForOwner(this IQueryable<Usuario> query, int propietarioId) =>
        query.Where(entity => entity.PropietarioId == propietarioId);
}
