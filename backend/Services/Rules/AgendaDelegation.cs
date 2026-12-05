namespace Alafe.Api.Services.Rules;

internal static class AgendaDelegation
{
    internal static HashSet<int> Resolve(IEnumerable<int> requestedIds, HashSet<int> existingIds,
        HashSet<int> delegableIds, bool preserveOutsideScope)
    {
        var desired = requestedIds.ToHashSet();
        if (desired.Any(id => !delegableIds.Contains(id) && !existingIds.Contains(id)))
            throw new ForbiddenException("Solo puedes asignar agendas activas que tienes permiso para administrar.");

        if (preserveOutsideScope) desired.UnionWith(existingIds.Except(delegableIds));
        return desired;
    }
}
