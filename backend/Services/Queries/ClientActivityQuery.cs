using Alafe.Api.Data;
using Alafe.Api.Data.Extensions;
using Alafe.Api.DTOs.Clientes;
using Alafe.Api.DTOs.Usuarios;
using Alafe.Api.Models;
using Alafe.Api.Security;
using Microsoft.EntityFrameworkCore;

namespace Alafe.Api.Services.Queries;

public sealed class ClientActivityQuery(AlafeDbContext db, IAgendaAccessService agendaAccess)
{
    public sealed record ClientActivity(int Total, DateTime? Last, IReadOnlyList<AgendaResumenDto> Agendas, IReadOnlyList<SaldoPorMonedaDto> Balances, bool HasEvents);

    public async Task<Dictionary<int, ClientActivity>> GetActivityAsync(int ownerId, int[] ids, CancellationToken ct)
    {
        if (ids.Length == 0) return [];
        var owned = db.Eventos.AsNoTracking().ForOwner(ownerId).Where(e => e.ClienteId != null && ids.Contains(e.ClienteId.Value));
        var accessibleIds = agendaAccess.QueryAccessibleAgendas().Select(a => a.Id);
        var visible = owned.Where(e => accessibleIds.Contains(e.AgendaId));
        var totals = await visible.GroupBy(e => e.ClienteId!.Value).Select(g => new {
            Id = g.Key, Total = g.Count(), Last = g.Max(e => (DateTime?)e.FechaInicioUtc),
            LastActive = g.Max(e => e.Estado != Evento.Cancelado ? (DateTime?)e.FechaInicioUtc : null)
        }).ToListAsync(ct);
        var agendas = await visible.Select(e => new { Id = e.ClienteId!.Value, AgendaId = e.AgendaId, Nombre = e.Agenda!.Nombre }).Distinct().ToListAsync(ct);
        var balances = await visible.Where(e => e.Estado != Evento.Cancelado)
            .GroupBy(e => new { Id = e.ClienteId!.Value, Moneda = e.MonedaCodigo })
            .Select(g => new { g.Key.Id, g.Key.Moneda, Monto = g.Sum(e => e.MontoTotal > e.MontoPagado ? e.MontoTotal - e.MontoPagado : 0m) })
            .Where(x => x.Monto > 0m).ToListAsync(ct);
        var withEvents = (await owned.Select(e => e.ClienteId!.Value).Distinct().ToListAsync(ct)).ToHashSet();
        var totalsById = totals.ToDictionary(x => x.Id);
        var agendasById = agendas.ToLookup(x => x.Id);
        var balancesById = balances.ToLookup(x => x.Id);
        return ids.ToDictionary(id => id, id => {
            totalsById.TryGetValue(id, out var total);
            return new ClientActivity(total?.Total ?? 0, total?.LastActive ?? total?.Last,
                agendasById[id].OrderBy(x => x.Nombre, StringComparer.CurrentCulture).ThenBy(x => x.AgendaId).Select(x => new AgendaResumenDto(x.AgendaId, x.Nombre)).ToArray(),
                balancesById[id].OrderBy(x => x.Moneda, StringComparer.Ordinal).Select(x => new SaldoPorMonedaDto(x.Moneda, x.Monto)).ToArray(), withEvents.Contains(id));
        });
    }

}
