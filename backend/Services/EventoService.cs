using Alafe.Api.Services.Rules;
using System.Data;
using System.Data.Common;
using Alafe.Api.Common;
using Alafe.Api.Data;
using Alafe.Api.Data.Extensions;
using Alafe.Api.DTOs.Eventos;
using Alafe.Api.Models;
using Alafe.Api.Security;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Alafe.Api.Services;

public sealed class EventoService(
    AlafeDbContext db, ICurrentUserService currentUser,
    IAgendaAccessService agendaAccess, EventoTimeZoneHelper timeHelper) : IEventoService
{
    private int OwnerId => currentUser.PropietarioId ?? throw new UnauthorizedAccessException("La sesión no contiene un propietario válido.");
    private int UserId => currentUser.UsuarioId ?? throw new UnauthorizedAccessException("La sesión no contiene un usuario válido.");

    public async Task<IReadOnlyList<EventoResumenDto>> GetEventosAsync(int agendaId, DateTime desdeLocal, DateTime hastaLocal, bool incluirCancelados, CancellationToken ct = default)
    {
        var agenda = await agendaAccess.GetAccessibleAgendaAsync(agendaId, ct);
        var rangoLocal = hastaLocal - desdeLocal;
        if (rangoLocal <= TimeSpan.Zero)
            throw new UnprocessableEntityException("hastaLocal debe ser posterior a desdeLocal.", "RANGO_FECHAS_INVALIDO");
        if (rangoLocal > TimeSpan.FromDays(120))
            throw new UnprocessableEntityException("El rango de consulta no puede exceder 120 días.", "RANGO_CONSULTA_EXCEDIDO");
        var desdeUtc = timeHelper.ConvertirLimite(agenda.ZonaHoraria, desdeLocal, "desdeLocal");
        var hastaUtc = timeHelper.ConvertirLimite(agenda.ZonaHoraria, hastaLocal, "hastaLocal");
        if (hastaUtc <= desdeUtc) throw new UnprocessableEntityException("hastaLocal debe ser posterior a desdeLocal.", "RANGO_FECHAS_INVALIDO");
        var query = db.Eventos.AsNoTracking().ForOwner(OwnerId).Where(e => e.AgendaId == agendaId && e.OcupacionInicioUtc < hastaUtc && e.OcupacionFinUtc > desdeUtc);
        if (!incluirCancelados) query = query.Where(e => e.Estado != Evento.Cancelado);
        return await query.OrderBy(e => e.FechaInicioUtc)
            .Select(e => new EventoResumenDto(e.Id, e.AgendaId, e.Titulo, e.Estado, e.EsEventoEspecial,
                e.InicioLocal, e.FinLocal, e.TieneDecoracion, e.DecoracionInicioLocal, e.FinEfectivoLocal, e.OcupacionFinUtc,
                e.HorasExtra, e.MonedaCodigo, e.MontoTotal, e.MontoPagado, e.MontoTotal - e.MontoPagado, e.Notas,
                e.Cliente != null ? e.Cliente.NombreCompleto : null))
            .ToListAsync(ct);
    }

    public async Task<EventoDetalleDto> GetEventoByIdAsync(int id, CancellationToken ct = default)
    {
        var ownerId = OwnerId;
        var accessible = agendaAccess.QueryAccessibleAgendas().Select(a => a.Id);
        var e = await db.Eventos.AsNoTracking().ForOwner(ownerId).Where(x => x.Id == id && accessible.Contains(x.AgendaId))
            .Include(x => x.Cliente).SingleOrDefaultAsync(ct) ?? throw NotFound();
        return ToDto(e);
    }

    public async Task<EventoDetalleDto> CreateAsync(CreateEventoRequest request, CancellationToken ct = default)
    {
        var ownerId = OwnerId;
        var agenda = await agendaAccess.GetAccessibleAgendaAsync(request.AgendaId, tracking: true, cancellationToken: ct);
        var clienteId = await ValidateClienteAsync(ownerId, request.ClienteId, ct);
        ValidateHorasExtra(request.HorasExtra);
        var times = timeHelper.Convertir(agenda.ZonaHoraria, request.InicioLocal, request.FinLocal,
            request.TieneDecoracion, request.DecoracionInicioLocal, request.DesambiguacionDst, request.HorasExtra);
        var money = await CalculateMoneyAsync(request, agenda.MonedaCodigo, ct);
        var nowUtc = DateTime.UtcNow;
        string? advanceMethod = null;
        DateTime advancePaidLocal = default;
        DateTime advancePaidUtc = default;
        if (money.Paid > 0)
        {
            advanceMethod = request.AnticipoMetodoPago?.Trim() ?? "Efectivo";
            if (advanceMethod is not ("Efectivo" or "Transferencia"))
                throw new UnprocessableEntityException("El método de pago del anticipo debe ser 'Efectivo' o 'Transferencia'.", "METODO_PAGO_INVALIDO");

            if (request.AnticipoFechaPagoLocal is null)
            {
                advancePaidUtc = nowUtc.TruncateToSeconds();
                advancePaidLocal = DateTime.SpecifyKind(
                    TimeZoneInfo.ConvertTimeFromUtc(advancePaidUtc, timeHelper.ResolverZona(agenda.ZonaHoraria)).TruncateToSeconds(),
                    DateTimeKind.Unspecified);
            }
            else
            {
                advancePaidLocal = DateTime.SpecifyKind(request.AnticipoFechaPagoLocal.Value.TruncateToSeconds(), DateTimeKind.Unspecified);
                var todayLocal = TimeZoneInfo.ConvertTimeFromUtc(nowUtc, timeHelper.ResolverZona(agenda.ZonaHoraria)).Date;
                if (advancePaidLocal.Date > todayLocal)
                    throw new UnprocessableEntityException("La fecha del anticipo no puede ser posterior al día actual en la zona del evento.",
                        "FECHA_PAGO_FUTURA", new { fechaPagoLocal = advancePaidLocal, fechaActualLocal = todayLocal });
                advancePaidUtc = timeHelper.ConvertirFechaHoraLocal(agenda.ZonaHoraria, advancePaidLocal,
                    "anticipoFechaPagoLocal", request.AnticipoFechaPagoAmbiguityPreference);
            }
        }
        var state = request.Estado ?? (!agenda.ExigirAnticipoParaConfirmar || money.Paid > 0 ? Evento.Confirmado : Evento.Pendiente);
        ValidateState(state);
        EnsureCanConfirm(agenda, state, money.Paid);

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        if (!agenda.PermitirTraslapes)
        {
            await AcquireAgendaLockAsync(ownerId, agenda.Id, tx, ct);
            await EnsureNoOverlapAsync(ownerId, agenda.Id, times, null, ct);
        }
        var entity = new Evento
        {
            PropietarioId = ownerId, AgendaId = agenda.Id, ClienteId = clienteId, Cliente = null,
            Titulo = request.Titulo.Trim(), Estado = state, EsEventoEspecial = request.EsEventoEspecial,
            ZonaHorariaIana = agenda.ZonaHoraria, InicioLocal = times.InicioLocal, FinLocal = times.FinLocal,
            FechaInicioUtc = times.FechaInicioUtc, FechaFinUtc = times.FechaFinUtc, FinEfectivoLocal = times.FinEfectivoLocal,
            TieneDecoracion = request.TieneDecoracion, DecoracionInicioLocal = times.DecoracionInicioLocal,
            DecoracionInicioUtc = times.DecoracionInicioUtc, OcupacionInicioUtc = times.OcupacionInicioUtc, OcupacionFinUtc = times.OcupacionFinUtc,
            MonedaCodigo = agenda.MonedaCodigo, CostoBase = request.CostoBase, HorasExtra = request.HorasExtra,
            CostoHoraExtra = request.CostoHoraExtra, MontoTotal = money.Total, AnticipoMonto = request.AnticipoMonto,
            AnticipoMonedaCodigo = money.AdvanceCurrency, AnticipoTipoCambio = money.Rate, MontoPagado = money.Paid,
            Notas = request.Notas.NormalizeOptional(), CreadoPorUsuarioId = UserId, FechaCreacion = nowUtc
        };
        db.Eventos.Add(entity);
        try
        {
            await db.SaveChangesAsync(ct);
            if (money.Paid > 0)
            {
                db.Movimientos.Add(new Movimiento
                {
                    PropietarioId = ownerId, AgendaId = agenda.Id, EventoId = entity.Id,
                    Tipo = "Pago", Concepto = "Anticipo", MetodoPago = advanceMethod!,
                    MonedaCodigo = money.AdvanceCurrency ?? agenda.MonedaCodigo,
                    MontoOriginal = request.AnticipoMonto, TipoCambio = money.Rate ?? 1.0000m,
                    MontoEquivalente = money.Paid, Referencia = request.AnticipoReferencia.NormalizeOptional(),
                    FechaPagoLocal = advancePaidLocal, FechaPagoUtc = advancePaidUtc,
                    FechaRegistroUtc = nowUtc.TruncateToSeconds(), RegistradoPorUsuarioId = UserId,
                    Notas = "Anticipo inicial"
                });
                await db.SaveChangesAsync(ct);
            }
            await tx.CommitAsync(ct);
        }
        catch (DbUpdateConcurrencyException) { await tx.RollbackAsync(ct); throw ConcurrencyConflict(); }
        return await GetEventoByIdAsync(entity.Id, ct);
    }

    public async Task<EventoDetalleDto> UpdateAsync(int id, UpdateEventoRequest request, CancellationToken ct = default)
    {
        var ownerId = OwnerId;
        var e = await GetTrackedAccessibleAsync(id, ownerId, ct);
        if (e.Estado == Evento.Cancelado) throw new ConflictException("No se puede editar un evento cancelado.", "EVENTO_CANCELADO");
        var row = DecodeRowVersion(request.RowVersion);
        var agenda = await agendaAccess.GetAccessibleAgendaAsync(e.AgendaId, tracking: false, cancellationToken: ct);
        ValidateHorasExtra(request.HorasExtra);
        var clienteId = await ValidateClienteAsync(ownerId, request.ClienteId, ct);
        var times = timeHelper.Convertir(e.ZonaHorariaIana, request.InicioLocal, request.FinLocal, request.TieneDecoracion,
            request.DecoracionInicioLocal, request.DesambiguacionDst, request.HorasExtra);
        var newTotal = CalculateTotal(request);
        if (newTotal < e.MontoPagado)
            throw new UnprocessableEntityException("El total no puede ser menor que lo pagado. Registra primero una devolución por la diferencia.",
                "TOTAL_MENOR_A_PAGADO", new { montoTotal = newTotal, montoPagado = e.MontoPagado });
        var resultingState = request.Estado == Evento.Pendiente ? Evento.Pendiente : e.Estado;
        EnsureCanConfirm(agenda, request.Estado == Evento.Confirmado ? Evento.Confirmado : resultingState, e.MontoPagado);
        var intervalChanged = e.InicioLocal != times.InicioLocal || e.FinLocal != times.FinLocal || e.TieneDecoracion != request.TieneDecoracion || e.DecoracionInicioLocal != times.DecoracionInicioLocal || e.HorasExtra != request.HorasExtra;
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        if (intervalChanged && !agenda.PermitirTraslapes)
        {
            await AcquireAgendaLockAsync(ownerId, e.AgendaId, tx, ct);
            await EnsureNoOverlapAsync(ownerId, e.AgendaId, times, e.Id, ct);
        }
        db.Entry(e).Property(x => x.RowVersion).OriginalValue = row;
        if (e.Cliente?.Id != clienteId) e.Cliente = null;
        e.ClienteId = clienteId; e.Titulo = request.Titulo.Trim(); e.EsEventoEspecial = request.EsEventoEspecial;
        e.InicioLocal = times.InicioLocal; e.FinLocal = times.FinLocal; e.FinEfectivoLocal = times.FinEfectivoLocal; e.FechaInicioUtc = times.FechaInicioUtc; e.FechaFinUtc = times.FechaFinUtc;
        e.TieneDecoracion = request.TieneDecoracion; e.DecoracionInicioLocal = times.DecoracionInicioLocal;
        e.DecoracionInicioUtc = times.DecoracionInicioUtc; e.OcupacionInicioUtc = times.OcupacionInicioUtc; e.OcupacionFinUtc = times.OcupacionFinUtc;
        e.CostoBase = request.CostoBase; e.HorasExtra = request.HorasExtra; e.CostoHoraExtra = request.CostoHoraExtra;
        e.MontoTotal = newTotal; e.Notas = request.Notas.NormalizeOptional();
        // A reservation can be returned to pending when its explicit no-advance confirmation is cleared.
        if (request.Estado == Evento.Pendiente) e.Estado = Evento.Pendiente;
        e.ActualizadoPorUsuarioId = UserId; e.FechaActualizacion = DateTime.UtcNow;
        try { await db.SaveChangesAsync(ct); await tx.CommitAsync(ct); }
        catch (DbUpdateConcurrencyException) { await tx.RollbackAsync(ct); throw ConcurrencyConflict(); }
        return await GetEventoByIdAsync(id, ct);
    }

    public Task<EventoDetalleDto> ConfirmarAsync(int id, ConfirmarEventoRequest request, CancellationToken ct = default) =>
        ChangeStatusAsync(id, request.RowVersion, (e, agenda) =>
        {
            if (e.Estado != Evento.Pendiente) throw StateConflict();
            EnsureCanConfirm(agenda, Evento.Confirmado, e.MontoPagado); e.Estado = Evento.Confirmado;
        }, lockAgenda: false, ct);

    public Task<EventoDetalleDto> CancelarAsync(int id, CancelarEventoRequest request, CancellationToken ct = default) =>
        ChangeStatusAsync(id, request.RowVersion, (e, _) =>
        {
            if (e.Estado is not (Evento.Pendiente or Evento.Confirmado)) throw StateConflict();
            if (request.MotivoCancelacion?.Length > 300)
                throw new UnprocessableEntityException("MotivoCancelacion no puede superar 300 caracteres.", "MOTIVO_CANCELACION_INVALIDO");
            e.Estado = Evento.Cancelado; e.CanceladoPorUsuarioId = UserId; e.CanceladoEnUtc = DateTime.UtcNow;
            e.MotivoCancelacion = request.MotivoCancelacion.NormalizeOptional();
        }, lockAgenda: false, ct);

    public async Task<EventoDetalleDto> ReactivarAsync(int id, ReactivarEventoRequest request, CancellationToken ct = default)
    {
        var dest = request.EstadoDestino ?? Evento.Pendiente;
        ValidateState(dest);
        return await ChangeStatusAsync(id, request.RowVersion, (e, agenda) =>
        {
            if (e.Estado != Evento.Cancelado) throw StateConflict();
            EnsureCanConfirm(agenda, dest, e.MontoPagado);
            e.Estado = dest; e.CanceladoPorUsuarioId = null; e.CanceladoEnUtc = null; e.MotivoCancelacion = null;
        }, lockAgenda: true, ct);
    }

    private async Task<EventoDetalleDto> ChangeStatusAsync(int id, string rowVersion, Action<Evento, Agenda> apply, bool lockAgenda, CancellationToken ct)
    {
        var owner = OwnerId; var e = await GetTrackedAccessibleAsync(id, owner, ct); var version = DecodeRowVersion(rowVersion);
        var agenda = await agendaAccess.GetAccessibleAgendaAsync(e.AgendaId, tracking: false, cancellationToken: ct);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        if (lockAgenda && !agenda.PermitirTraslapes)
        {
            await AcquireAgendaLockAsync(owner, agenda.Id, tx, ct);
            var times = new EventoHorarioConvertido(e.InicioLocal, e.FinLocal, e.FechaInicioUtc, e.FechaFinUtc,
                e.DecoracionInicioLocal, e.DecoracionInicioUtc, e.OcupacionInicioUtc, e.FinEfectivoLocal, e.OcupacionFinUtc);
            await EnsureNoOverlapAsync(owner, agenda.Id, times, e.Id, ct);
        }
        db.Entry(e).Property(x => x.RowVersion).OriginalValue = version;
        apply(e, agenda); e.ActualizadoPorUsuarioId = UserId; e.FechaActualizacion = DateTime.UtcNow;
        try { await db.SaveChangesAsync(ct); await tx.CommitAsync(ct); }
        catch (DbUpdateConcurrencyException) { await tx.RollbackAsync(ct); throw ConcurrencyConflict(); }
        return await GetEventoByIdAsync(id, ct);
    }

    public async Task DeleteAsync(int id, CancellationToken ct = default)
    {
        var ownerId = OwnerId;
        var e = await GetTrackedAccessibleAsync(id, ownerId, ct);
        if (e.MontoPagado > 0 || await db.Movimientos.AnyAsync(m => m.PropietarioId == ownerId && m.EventoId == e.Id, ct))
            throw new ConflictException("El evento tiene historial de movimientos; cancélalo en lugar de eliminarlo.", "EVENTO_CON_PAGOS");
        db.Eventos.Remove(e);
        try { await db.SaveChangesAsync(ct); } catch (DbUpdateConcurrencyException) { throw ConcurrencyConflict(); }
    }

    private async Task<Evento> GetTrackedAccessibleAsync(int id, int ownerId, CancellationToken ct)
    {
        var accessible = agendaAccess.QueryAccessibleAgendas().Select(a => a.Id);
        return await db.Eventos.ForOwner(ownerId).Where(e => e.Id == id && accessible.Contains(e.AgendaId))
            .Include(e => e.Cliente).AsTracking().SingleOrDefaultAsync(ct) ?? throw NotFound();
    }

    private async Task EnsureNoOverlapAsync(int owner, int agenda, EventoHorarioConvertido n, int? currentId, CancellationToken ct)
    {
        var conflict = await db.Eventos.AsNoTracking().ForOwner(owner).Where(e => e.AgendaId == agenda && e.Estado != Evento.Cancelado &&
                (!currentId.HasValue || e.Id != currentId.Value) && e.OcupacionInicioUtc < n.OcupacionFinUtc && e.OcupacionFinUtc > n.OcupacionInicioUtc)
            .Select(e => new { eventoId = e.Id, titulo = e.Titulo, inicioLocal = e.InicioLocal, finLocal = e.FinLocal, decoracionInicioLocal = e.DecoracionInicioLocal, finEfectivoLocal = e.FinEfectivoLocal, horasExtra = e.HorasExtra })
            .FirstOrDefaultAsync(ct);
        if (conflict is not null) throw new ConflictException("El horario se traslapa con otro evento.", "EVENTO_TRASLAPE", conflict);
    }

    private async Task<int?> ValidateClienteAsync(int ownerId, int? clienteId, CancellationToken ct)
    {
        if (!clienteId.HasValue) return null;
        if (clienteId.Value <= 0)
            throw new UnprocessableEntityException("ClienteId debe ser mayor que cero.", "CLIENTE_INVALIDO");

        var cliente = await db.Clientes.AsNoTracking().ForOwner(ownerId)
            .SingleOrDefaultAsync(c => c.Id == clienteId.Value, ct)
            ?? throw new KeyNotFoundException("El cliente no existe en este espacio de trabajo.");
        if (!cliente.Activo) throw new UnprocessableEntityException("El cliente está inactivo.", "CLIENTE_INACTIVO");
        return cliente.Id;
    }

    private async Task AcquireAgendaLockAsync(int owner, int agenda, IDbContextTransaction tx, CancellationToken ct)
    {
        var result = await db.Database.AcquireExclusiveAppLockAsync(tx, $"agenda:{owner}:{agenda}", 5000, ct);
        if (result < 0) throw new ServiceUnavailableException("La agenda está ocupada; vuelve a intentar.", "AGENDA_OCUPADA", new { propietarioId = owner, agendaId = agenda });
    }

    private async Task<(decimal Total, decimal Paid, string? AdvanceCurrency, decimal? Rate)> CalculateMoneyAsync(EventoEditableRequest r, string currency, CancellationToken ct)
    {
        var total = CalculateTotal(r);
        if (r.AnticipoMonto == 0) return (total, 0, null, null);
        var advanceCode = string.IsNullOrWhiteSpace(r.AnticipoMonedaCodigo) ? currency : r.AnticipoMonedaCodigo.Trim().ToUpperInvariant();
        if (!await db.Monedas.AnyAsync(m => m.Codigo == advanceCode && m.Activo && m.HabilitadaEnMovimiento, ct))
            throw new UnprocessableEntityException("La moneda debe estar activa y habilitada para movimientos.", "MONEDA_INVALIDA");
        decimal paid; decimal? rate;
        if (advanceCode != currency)
        {
            if (r.AnticipoTipoCambio is null or <= 0) throw new UnprocessableEntityException("El tipo de cambio debe ser mayor que cero.", "TIPO_CAMBIO_INVALIDO");
            rate = r.AnticipoTipoCambio;
        }
        else rate = null;
        var conversion = CurrencyConversion.Convertir(r.AnticipoMonto, advanceCode, currency, rate ?? 1.0000m);
        paid = MoneyRules.Amount(conversion.MontoEquivalente, "MontoEquivalente");
        if (paid > total) throw new UnprocessableEntityException("El anticipo convertido supera el total del evento.", "ANTICIPO_SUPERA_TOTAL");
        return (total, paid, advanceCode, rate);
    }

    private static decimal CalculateTotal(EventoEditableRequest r)
    {
        ValidateHorasExtra(r.HorasExtra);
        MoneyRules.Amount(r.CostoBase, nameof(r.CostoBase));
        MoneyRules.Amount(r.CostoHoraExtra, nameof(r.CostoHoraExtra));
        MoneyRules.Amount(r.AnticipoMonto, nameof(r.AnticipoMonto));
        if (r.AnticipoTipoCambio.HasValue)
            MoneyRules.ExchangeRate(r.AnticipoTipoCambio.Value, nameof(r.AnticipoTipoCambio));
        return MoneyRules.Amount(r.CostoBase + r.HorasExtra * r.CostoHoraExtra, "MontoTotal");
    }

    private static void ValidateHorasExtra(decimal hours)
    {
        if (hours < 0 || hours != decimal.Truncate(hours))
            throw new UnprocessableEntityException("Las horas extra deben ser un entero mayor o igual que cero.", "HORAS_EXTRA_INVALIDAS");
    }

    private static void EnsureCanConfirm(Agenda agenda, string state, decimal paid)
    {
        if (state == Evento.Confirmado && agenda.ExigirAnticipoParaConfirmar && paid <= 0)
            throw new UnprocessableEntityException("Se requiere anticipo para confirmar este evento.", "ANTICIPO_REQUERIDO_PARA_CONFIRMAR");
    }
    private static void ValidateState(string state)
    {
        if (state is not (Evento.Pendiente or Evento.Confirmado)) throw new UnprocessableEntityException("El estado inicial no es válido.", "ESTADO_EVENTO_INVALIDO");
    }
    private static byte[] DecodeRowVersion(string text)
    {
        try { var bytes = Convert.FromBase64String(text); if (bytes.Length == 0) throw new FormatException(); return bytes; }
        catch (FormatException) { throw new UnprocessableEntityException("RowVersion debe ser una cadena Base64 válida.", "ROW_VERSION_INVALIDA"); }
    }
    private static KeyNotFoundException NotFound() => new("El evento no existe o no está asignado a una agenda accesible.");
    private static ConflictException StateConflict() => new("La transición solicitada no es válida para el estado actual.", "TRANSICION_ESTADO_INVALIDA");
    private static ConflictException ConcurrencyConflict() => new("El evento cambió desde que se consultó. Recarga e inténtalo de nuevo.", "CONCURRENCY_CONFLICT");

    private static EventoDetalleDto ToDto(Evento e) => new(e.Id, e.AgendaId, e.ClienteId,
        e.Cliente != null ? e.Cliente.NombreCompleto : null, e.Cliente != null ? e.Cliente.Telefono : null,
        e.Titulo, e.Estado, e.EsEventoEspecial, e.ZonaHorariaIana,
        DateTime.SpecifyKind(e.InicioLocal, DateTimeKind.Unspecified), DateTime.SpecifyKind(e.FinLocal, DateTimeKind.Unspecified), DateTime.SpecifyKind(e.FinEfectivoLocal, DateTimeKind.Unspecified),
        DateTime.SpecifyKind(e.FechaInicioUtc, DateTimeKind.Utc), DateTime.SpecifyKind(e.FechaFinUtc, DateTimeKind.Utc),
        e.TieneDecoracion, e.DecoracionInicioLocal is null ? null : DateTime.SpecifyKind(e.DecoracionInicioLocal.Value, DateTimeKind.Unspecified),
        e.DecoracionInicioUtc is null ? null : DateTime.SpecifyKind(e.DecoracionInicioUtc.Value, DateTimeKind.Utc),
        DateTime.SpecifyKind(e.OcupacionInicioUtc, DateTimeKind.Utc), DateTime.SpecifyKind(e.OcupacionFinUtc, DateTimeKind.Utc), e.MonedaCodigo, e.CostoBase, e.HorasExtra, e.CostoHoraExtra,
        e.MontoTotal, e.AnticipoMonto, e.AnticipoMonedaCodigo, e.AnticipoTipoCambio, e.MontoPagado, e.MontoTotal - e.MontoPagado,
        e.Notas, e.CreadoPorUsuarioId, e.ActualizadoPorUsuarioId, e.CanceladoPorUsuarioId,
        e.CanceladoEnUtc is null ? null : DateTime.SpecifyKind(e.CanceladoEnUtc.Value, DateTimeKind.Utc), e.MotivoCancelacion,
        DateTime.SpecifyKind(e.FechaCreacion, DateTimeKind.Utc), e.FechaActualizacion is null ? null : DateTime.SpecifyKind(e.FechaActualizacion.Value, DateTimeKind.Utc), Convert.ToBase64String(e.RowVersion));
}
