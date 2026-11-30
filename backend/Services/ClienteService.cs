using System.Data;
using Alafe.Api.Common;
using Alafe.Api.Data;
using Alafe.Api.Data.Extensions;
using Alafe.Api.DTOs.Clientes;
using Alafe.Api.DTOs.Usuarios;
using Alafe.Api.Models;
using Alafe.Api.Security;
using Microsoft.EntityFrameworkCore;

namespace Alafe.Api.Services;

public sealed class ClienteService(AlafeDbContext db, ICurrentUserService currentUser,
    IAgendaAccessService agendaAccess) : IClienteService
{
    private static readonly HashSet<string> Tonos = new(StringComparer.OrdinalIgnoreCase) { "accent", "success", "warning", "danger", "info", "neutral" };
    private int OwnerId => currentUser.PropietarioId ?? throw new UnauthorizedAccessException("La sesión no contiene un propietario válido.");

    public async Task<ClientesPaginadosDto> GetClientesAsync(int pagina, int tamanoPagina, string? busqueda, bool? activo, int? etiquetaId, CancellationToken ct = default)
    {
        var ownerId = OwnerId;
        var owned = db.Clientes.AsNoTracking().ForOwner(ownerId);
        var stats = await owned.GroupBy(c => c.PropietarioId).Select(g => new { Total = g.Count(), Activos = g.Sum(c => c.Activo ? 1 : 0) }).SingleOrDefaultAsync(ct);
        var estadisticas = new ClientesEstadisticasDto(stats?.Total ?? 0, stats?.Activos ?? 0, (stats?.Total ?? 0) - (stats?.Activos ?? 0));
        var query = owned;
        var term = busqueda?.Trim();
        if (!string.IsNullOrEmpty(term)) query = query.Where(c => c.NombreCompleto.Contains(term) || c.Telefono.Contains(term) || (c.Correo != null && c.Correo.Contains(term)) || (c.Direccion != null && c.Direccion.Contains(term)));
        if (activo.HasValue) query = query.Where(c => c.Activo == activo.Value);
        if (etiquetaId.HasValue) query = query.Where(c => c.ClienteEtiquetas.Any(ce => ce.EtiquetaId == etiquetaId.Value && ce.Etiqueta != null && ce.Etiqueta.PropietarioId == ownerId));
        var totalItems = await query.CountAsync(ct);
        var totalPaginas = totalItems == 0 ? 0 : (int)Math.Ceiling(totalItems / (double)tamanoPagina);
        pagina = totalPaginas == 0 ? 1 : Math.Min(pagina, totalPaginas);
        var page = await query.OrderByDescending(c => c.Activo).ThenBy(c => c.NombreCompleto).ThenBy(c => c.Id)
            .Skip((pagina - 1) * tamanoPagina).Take(tamanoPagina)
            .Select(c => new { Cliente = c, Etiquetas = c.ClienteEtiquetas.Where(ce => ce.Etiqueta != null && ce.Etiqueta.PropietarioId == ownerId).Select(ce => new EtiquetaResumenDto(ce.Etiqueta!.Id, ce.Etiqueta.Nombre, ce.Etiqueta.Tono)).ToList() })
            .ToListAsync(ct);
        var activity = await GetActivityAsync(ownerId, page.Select(x => x.Cliente.Id).ToArray(), ct);
        var items = page.Select(x => ToDto(x.Cliente, x.Etiquetas, activity)).ToArray();
        return new ClientesPaginadosDto(items, pagina, tamanoPagina, totalItems, totalPaginas, pagina > 1, pagina < totalPaginas, estadisticas);
    }

    public async Task<ClienteDto> CreateClienteAsync(CrearClienteRequest request, CancellationToken ct = default)
    {
        var ownerId = OwnerId;
        var country = request.TelefonoPaisCodigo.Trim().ToUpperInvariant();
        await db.EnsurePhoneCountryAsync(country, ct);
        var tagIds = await ValidateTagsAsync(ownerId, request.EtiquetaIds, ct);
        var cliente = new Cliente { PropietarioId = ownerId, NombreCompleto = request.NombreCompleto.Trim(), TelefonoPaisCodigo = country, Telefono = request.Telefono.Trim(), Correo = request.Correo.NormalizeOptional(), Direccion = request.Direccion.NormalizeOptional(), Notas = request.Notas.NormalizeOptional(), Activo = true, FechaCreacion = DateTime.UtcNow };
        cliente.ClienteEtiquetas = tagIds.Select(id => new ClienteEtiqueta { Cliente = cliente, EtiquetaId = id }).ToList();
        db.Clientes.Add(cliente);
        await db.SaveChangesAsync(ct);
        return await GetClienteDtoAsync(ownerId, cliente.Id, ct);
    }

    public async Task<ClienteDto> UpdateClienteAsync(int id, ActualizarClienteRequest request, CancellationToken ct = default)
    {
        var ownerId = OwnerId;
        var cliente = await db.Clientes.ForOwner(ownerId).SingleOrDefaultAsync(c => c.Id == id, ct) ?? throw new KeyNotFoundException("El cliente no existe en este espacio de trabajo.");
        var country = request.TelefonoPaisCodigo.Trim().ToUpperInvariant();
        await db.EnsurePhoneCountryAsync(country, ct);
        var tagIds = await ValidateTagsAsync(ownerId, request.EtiquetaIds, ct);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        cliente.NombreCompleto = request.NombreCompleto.Trim(); cliente.TelefonoPaisCodigo = country; cliente.Telefono = request.Telefono.Trim();
        cliente.Correo = request.Correo.NormalizeOptional(); cliente.Direccion = request.Direccion.NormalizeOptional(); cliente.Notas = request.Notas.NormalizeOptional();
        cliente.Activo = request.Activo; cliente.FechaActualizacion = DateTime.UtcNow;
        if (request.EtiquetaIds is not null)
        {
            var existing = await db.ClienteEtiquetas.Where(ce => ce.ClienteId == id && ce.Cliente != null && ce.Cliente.PropietarioId == ownerId).ToListAsync(ct);
            var wanted = tagIds.ToHashSet();
            db.ClienteEtiquetas.RemoveRange(existing.Where(ce => !wanted.Contains(ce.EtiquetaId)));
            var current = existing.Select(ce => ce.EtiquetaId).ToHashSet();
            db.ClienteEtiquetas.AddRange(tagIds.Where(tagId => !current.Contains(tagId)).Select(tagId => new ClienteEtiqueta { ClienteId = id, EtiquetaId = tagId }));
        }
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
        return await GetClienteDtoAsync(ownerId, id, ct);
    }

    public async Task EliminarAsync(int id, CancellationToken cancellationToken = default)
    {
        var propietarioId = OwnerId;
        var cliente = await db.Clientes.ForOwner(propietarioId).SingleOrDefaultAsync(c => c.Id == id, cancellationToken)
            ?? throw new KeyNotFoundException("El cliente no existe en este espacio de trabajo.");

        var eventosAsociados = await ContarEventosAsociadosAsync(propietarioId, cliente.Id, cancellationToken);
        if (eventosAsociados > 0)
            throw new ConflictException("No se puede eliminar el cliente porque tiene eventos asociados. Puedes desactivarlo para conservar su historial.");

        await using var tx = await db.Database.BeginTransactionAsync(cancellationToken);
        var relaciones = await db.ClienteEtiquetas
            .Where(ce => ce.ClienteId == cliente.Id && ce.Cliente != null && ce.Cliente.PropietarioId == propietarioId)
            .ToListAsync(cancellationToken);
        db.ClienteEtiquetas.RemoveRange(relaciones);
        db.Clientes.Remove(cliente);
        await db.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);
    }

    private Task<int> ContarEventosAsociadosAsync(int propietarioId, int clienteId, CancellationToken cancellationToken) =>
        db.Eventos.AsNoTracking().ForOwner(propietarioId).CountAsync(e => e.ClienteId == clienteId, cancellationToken);

    public async Task<ClienteEventosPaginadosDto> GetEventosAsync(int id, int pagina, int tamanoPagina, CancellationToken ct = default)
    {
        var ownerId = OwnerId;
        var cliente = await db.Clientes.AsNoTracking().ForOwner(ownerId).Where(c => c.Id == id).Select(c => new { c.Id, c.NombreCompleto }).SingleOrDefaultAsync(ct)
            ?? throw new KeyNotFoundException("El cliente no existe en este espacio de trabajo.");
        var accessibleAgendaIds = agendaAccess.QueryAccessibleAgendas().Select(a => a.Id);
        var eventos = db.Eventos.AsNoTracking().ForOwner(ownerId)
            .Where(e => e.ClienteId == id && accessibleAgendaIds.Contains(e.AgendaId));
        var totalItems = await eventos.CountAsync(ct);
        var totalPaginas = totalItems == 0 ? 0 : (int)Math.Ceiling(totalItems / (double)tamanoPagina);
        pagina = totalPaginas == 0 ? 1 : Math.Min(pagina, totalPaginas);
        var items = await eventos.OrderByDescending(e => e.FechaInicioUtc).ThenByDescending(e => e.Id)
            .Skip((pagina - 1) * tamanoPagina).Take(tamanoPagina)
            .Select(e => new ClienteEventoResumenDto(e.Id, e.Titulo, e.Agenda!.Nombre, e.InicioLocal, e.FinLocal,
                e.Estado, e.MontoTotal, e.MontoTotal - e.MontoPagado, e.MonedaCodigo)).ToListAsync(ct);
        return new ClienteEventosPaginadosDto(cliente.Id, cliente.NombreCompleto, items, pagina, tamanoPagina,
            totalItems, totalPaginas, pagina > 1, pagina < totalPaginas);
    }

    public async Task<IReadOnlyList<EtiquetaClienteDto>> GetEtiquetasAsync(CancellationToken ct = default)
    {
        var ownerId = OwnerId;
        return await db.EtiquetasCliente.AsNoTracking().ForOwner(ownerId).OrderBy(e => e.Nombre)
            .Select(e => new EtiquetaClienteDto(e.Id, e.Nombre, e.Descripcion, e.Tono, e.Activo, e.ClienteEtiquetas.Count(ce => ce.Cliente != null && ce.Cliente.PropietarioId == ownerId))).ToListAsync(ct);
    }

    public async Task<EtiquetaClienteDto> CreateEtiquetaAsync(CrearEtiquetaClienteRequest request, CancellationToken ct = default)
    {
        var ownerId = OwnerId; var name = request.Nombre.Trim(); var tone = NormalizeTone(request.Tono);
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        if (await db.EtiquetasCliente.ForOwner(ownerId).AnyAsync(e => e.Nombre == name, ct)) throw new ConflictException("Ya existe una etiqueta con ese nombre.");
        var entity = new EtiquetaCliente { PropietarioId = ownerId, Nombre = name, Descripcion = request.Descripcion.NormalizeOptional(), Tono = tone, Activo = true, FechaCreacion = DateTime.UtcNow };
        db.EtiquetasCliente.Add(entity); await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
        return new EtiquetaClienteDto(entity.Id, entity.Nombre, entity.Descripcion, entity.Tono, entity.Activo, 0);
    }

    public async Task<EtiquetaClienteDto> UpdateEtiquetaAsync(int id, ActualizarEtiquetaClienteRequest request, CancellationToken ct = default)
    {
        var ownerId = OwnerId; var entity = await db.EtiquetasCliente.ForOwner(ownerId).SingleOrDefaultAsync(e => e.Id == id, ct) ?? throw new KeyNotFoundException("La etiqueta no existe en este espacio de trabajo.");
        var name = request.Nombre.Trim(); var tone = NormalizeTone(request.Tono);
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        if (await db.EtiquetasCliente.ForOwner(ownerId).AnyAsync(e => e.Id != id && e.Nombre == name, ct)) throw new ConflictException("Ya existe una etiqueta con ese nombre.");
        entity.Nombre = name; entity.Descripcion = request.Descripcion.NormalizeOptional(); entity.Tono = tone; entity.Activo = request.Activo;
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
        var total = await db.ClienteEtiquetas.CountAsync(ce => ce.EtiquetaId == id && ce.Cliente != null && ce.Cliente.PropietarioId == ownerId, ct);
        return new EtiquetaClienteDto(entity.Id, entity.Nombre, entity.Descripcion, entity.Tono, entity.Activo, total);
    }

    public async Task DeleteEtiquetaAsync(int id, CancellationToken ct = default)
    {
        var ownerId = OwnerId;
        var entity = await db.EtiquetasCliente.ForOwner(ownerId).SingleOrDefaultAsync(e => e.Id == id, ct) ?? throw new KeyNotFoundException("La etiqueta no existe en este espacio de trabajo.");
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var relations = await db.ClienteEtiquetas.Where(ce => ce.EtiquetaId == id && ce.Cliente != null && ce.Cliente.PropietarioId == ownerId).ToListAsync(ct);
        db.ClienteEtiquetas.RemoveRange(relations); db.EtiquetasCliente.Remove(entity);
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
    }

    public Task<ClienteDto> GetByIdAsync(int id, CancellationToken ct = default) => GetClienteDtoAsync(OwnerId, id, ct);

    private async Task<ClienteDto> GetClienteDtoAsync(int ownerId, int id, CancellationToken ct)
    {
        var row = await db.Clientes.AsNoTracking().ForOwner(ownerId).Where(c => c.Id == id)
            .Select(c => new { Cliente = c, Etiquetas = c.ClienteEtiquetas.Where(ce => ce.Etiqueta != null && ce.Etiqueta.PropietarioId == ownerId).Select(ce => new EtiquetaResumenDto(ce.Etiqueta!.Id, ce.Etiqueta.Nombre, ce.Etiqueta.Tono)).ToList() }).SingleOrDefaultAsync(ct)
            ?? throw new KeyNotFoundException("El cliente no existe en este espacio de trabajo.");
        var activity = await GetActivityAsync(ownerId, [id], ct);
        return ToDto(row.Cliente, row.Etiquetas, activity);
    }

    private sealed record ClientActivity(int Total, DateTime? Last, IReadOnlyList<AgendaResumenDto> Agendas, IReadOnlyList<SaldoPorMonedaDto> Balances, bool HasEvents);

    private async Task<Dictionary<int, ClientActivity>> GetActivityAsync(int ownerId, int[] ids, CancellationToken ct)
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
        return ids.ToDictionary(id => id, id => {
            var total = totals.FirstOrDefault(x => x.Id == id);
            return new ClientActivity(total?.Total ?? 0, total?.LastActive ?? total?.Last,
                agendas.Where(x => x.Id == id).OrderBy(x => x.Nombre, StringComparer.CurrentCulture).ThenBy(x => x.AgendaId).Select(x => new AgendaResumenDto(x.AgendaId, x.Nombre)).ToArray(),
                balances.Where(x => x.Id == id).OrderBy(x => x.Moneda, StringComparer.Ordinal).Select(x => new SaldoPorMonedaDto(x.Moneda, x.Monto)).ToArray(), withEvents.Contains(id));
        });
    }

    private static ClienteDto ToDto(Cliente c, IReadOnlyList<EtiquetaResumenDto> tags, Dictionary<int, ClientActivity> activity)
    {
        var a = activity[c.Id];
        // Se conserva la suma legada (0 sin saldos y el monto exacto con una moneda).
        // En multimoneda usar SaldosPendientes: esta suma no convierte monedas.
        var saldoPendiente = a.Balances.Sum(x => x.Monto);
        return new ClienteDto(c.Id, c.NombreCompleto, c.TelefonoPaisCodigo, c.Telefono, c.Correo, c.Direccion, c.Notas, c.Activo, c.FechaCreacion,
            a.Total, a.Last, saldoPendiente, a.Agendas, tags, a.Balances, a.HasEvents);
    }
    private async Task<List<int>> ValidateTagsAsync(int ownerId, IReadOnlyCollection<int>? ids, CancellationToken ct)
    {
        var distinct = (ids ?? Array.Empty<int>()).Distinct().ToList();
        if (distinct.Count == 0) return distinct;
        var count = await db.EtiquetasCliente.ForOwner(ownerId).CountAsync(e => e.Activo && distinct.Contains(e.Id), ct);
        if (count != distinct.Count) throw new ArgumentException("Una o más etiquetas no pertenecen a este espacio de trabajo o no están activas.");
        return distinct;
    }
    private static string NormalizeTone(string? tone)
    {
        var normalized = tone?.Trim().ToLowerInvariant() ?? "";
        if (!Tonos.Contains(normalized)) throw new ArgumentException("El tono debe ser accent, success, warning, danger, info o neutral.");
        return normalized;
    }
}
