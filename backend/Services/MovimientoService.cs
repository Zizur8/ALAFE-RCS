using Alafe.Api.Services.Rules;
using Alafe.Api.Common;
using Alafe.Api.Data;
using Alafe.Api.Data.Extensions;
using Alafe.Api.DTOs.Movimientos;
using Alafe.Api.Models;
using Alafe.Api.Security;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Alafe.Api.Services;

public sealed class MovimientoService(
    AlafeDbContext db, ICurrentUserService currentUser, IAgendaAccessService agendaAccess,
    EventoTimeZoneHelper timeHelper, PermissionAccess permissionAccess) : IMovimientoService
{
    private int PropietarioId => currentUser.PropietarioId ?? throw new UnauthorizedAccessException("La sesión no contiene un propietario válido.");
    private int UsuarioId => currentUser.UsuarioId ?? throw new UnauthorizedAccessException("La sesión no contiene un usuario válido.");

    public async Task<EventoMovimientosResponseDto> GetByEventoAsync(int eventoId, CancellationToken ct = default)
    {
        var ownerId = PropietarioId;
        var accessibleAgendaIds = agendaAccess.QueryAccessibleAgendas().Select(a => a.Id);
        var evento = await db.Eventos.AsNoTracking().ForOwner(ownerId)
            .Where(e => accessibleAgendaIds.Contains(e.AgendaId))
            .Include(e => e.Cliente).Include(e => e.Agenda)
            .SingleOrDefaultAsync(e => e.Id == eventoId, ct)
            ?? throw new KeyNotFoundException("El evento no existe en este espacio de trabajo.");

        var movimientos = await db.Movimientos.AsNoTracking()
            .Where(m => m.PropietarioId == ownerId && m.EventoId == eventoId)
            .OrderByDescending(m => m.FechaPagoUtc).ThenByDescending(m => m.Id)
            .Select(m => new MovimientoDto(
                m.Id, m.EventoId, m.Tipo, m.Concepto, m.MetodoPago, m.MonedaCodigo,
                m.MontoOriginal, m.TipoCambio, m.MontoEquivalente, m.Referencia, m.Notas,
                m.FechaPagoLocal, m.FechaPagoUtc, m.FechaRegistroUtc,
                m.RegistradoPorUsuarioId, m.RegistradoPorUsuario!.NombreCompleto,
                m.Anulado, m.AnuladoEnUtc, m.AnuladoPorUsuarioId,
                m.AnuladoPorUsuario == null ? null : m.AnuladoPorUsuario.NombreCompleto,
                m.MotivoAnulacion, Convert.ToBase64String(m.RowVersion)))
            .ToListAsync(ct);

        var normalizedMovimientos = movimientos.Select(m => m with
        {
            FechaPagoLocal = DateTime.SpecifyKind(m.FechaPagoLocal, DateTimeKind.Unspecified),
            FechaPagoUtc = DateTime.SpecifyKind(m.FechaPagoUtc, DateTimeKind.Utc),
            FechaRegistroUtc = DateTime.SpecifyKind(m.FechaRegistroUtc, DateTimeKind.Utc),
            AnuladoEnUtc = m.AnuladoEnUtc is null ? null : DateTime.SpecifyKind(m.AnuladoEnUtc.Value, DateTimeKind.Utc)
        }).ToArray();

        return ToResponse(evento, normalizedMovimientos);
    }

    public async Task CreateAsync(int eventoId, CreateMovimientoRequest request, CancellationToken ct = default)
    {
        var ownerId = PropietarioId;
        var userId = UsuarioId;
        var (tipo, concepto, metodo) = PaymentRules.NormalizeMovement(request.Tipo, request.Concepto, request.MetodoPago);
        if (!await permissionAccess.HasAsync(MovementPermissions.ForType(tipo), ct))
            throw new ForbiddenException("No tienes permiso para registrar este tipo de movimiento.");

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await AcquireEventoLockAsync(ownerId, eventoId, tx, ct);

        var accessibleAgendaIds = agendaAccess.QueryAccessibleAgendas().Select(a => a.Id);
        var evento = await db.Eventos.ForOwner(ownerId).Include(e => e.Agenda)
            .SingleOrDefaultAsync(e => e.Id == eventoId && accessibleAgendaIds.Contains(e.AgendaId), ct)
            ?? throw new KeyNotFoundException("El evento no existe en este espacio de trabajo.");
        if (evento.Agenda is null) throw new KeyNotFoundException("La agenda del evento no existe en este espacio de trabajo.");

        if (!string.IsNullOrWhiteSpace(request.EventoRowVersion))
        {
            var expectedVersion = DecodeRowVersion(request.EventoRowVersion);
            if (!evento.RowVersion.SequenceEqual(expectedVersion)) throw EventConcurrencyConflict();
        }

        PaymentRules.ValidateMovementAmounts(request.MontoOriginal, request.TipoCambio);
        if (request.Referencia?.Length > 100 || request.Notas?.Length > 300)
            throw Invalid("La referencia admite hasta 100 caracteres y las notas hasta 300.", "LONGITUD_MOVIMIENTO_INVALIDA");

        var monedaCodigo = PaymentRules.NormalizeCurrency(request.MonedaCodigo);
        if (string.IsNullOrWhiteSpace(monedaCodigo) || monedaCodigo.Length != 3 ||
            !await db.Monedas.AnyAsync(m => m.Codigo == monedaCodigo && m.Activo && m.HabilitadaEnMovimiento, ct))
            throw Invalid("La moneda debe estar activa y habilitada para movimientos.", "MONEDA_INVALIDA", new { monedaCodigo });

        var (tipoCambio, montoEquivalente) = PaymentRules.ConvertMovement(request.MontoOriginal, monedaCodigo!, evento.MonedaCodigo, request.TipoCambio);

        var nowUtc = DateTime.UtcNow.TruncateToSeconds();
        var (fechaLocal, fechaUtc) = PaymentRules.PaymentDate(request.FechaPagoLocal, nowUtc, evento.ZonaHorariaIana,
            "fechaPagoLocal", request.FechaPagoAmbiguityPreference, timeHelper, isAdvance: false);

        EventStatePolicy.ValidateMovementState(tipo, evento.Estado);
        PaymentRules.ValidateMovementLimit(tipo, montoEquivalente, evento.MontoPagado, evento.MontoTotal);
        evento.Estado = EventStatePolicy.AfterPayment(tipo, evento.Estado);

        var movimiento = new Movimiento
        {
            PropietarioId = ownerId, AgendaId = evento.AgendaId, EventoId = evento.Id,
            Tipo = tipo!, Concepto = concepto!, MetodoPago = metodo!, MonedaCodigo = monedaCodigo!,
            MontoOriginal = request.MontoOriginal, TipoCambio = tipoCambio, MontoEquivalente = montoEquivalente,
            Referencia = request.Referencia.NormalizeOptional(), Notas = request.Notas.NormalizeOptional(),
            FechaPagoLocal = fechaLocal, FechaPagoUtc = fechaUtc, FechaRegistroUtc = nowUtc,
            RegistradoPorUsuarioId = userId
        };
        db.Movimientos.Add(movimiento);
        evento.ActualizadoPorUsuarioId = userId;
        evento.FechaActualizacion = nowUtc;
        try
        {
            await db.SaveChangesAsync(ct);
            evento.MontoPagado = await CalculatePaidAsync(ownerId, evento.Id, ct);
            evento.Estado = EventStatePolicy.AfterBalanceChange(evento.Estado, evento.MontoPagado, evento.Agenda.ExigirAnticipoParaConfirmar);
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            await tx.RollbackAsync(ct);
            throw EventConcurrencyConflict();
        }

    }

    public async Task AnularAsync(int eventoId, int movimientoId,
        AnularMovimientoRequest request, CancellationToken ct = default)
    {
        var ownerId = PropietarioId;
        var userId = UsuarioId;
        var motivo = request.Motivo.NormalizeOptional();
        if (string.IsNullOrWhiteSpace(motivo) || motivo.Length > 300)
            throw Invalid("El motivo de anulación es obligatorio y admite hasta 300 caracteres.", "MOTIVO_ANULACION_INVALIDO");
        if (string.IsNullOrWhiteSpace(request.RowVersion))
            throw Invalid("RowVersion es obligatorio.", "ROW_VERSION_INVALIDA");
        var expectedVersion = DecodeRowVersion(request.RowVersion);

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await AcquireEventoLockAsync(ownerId, eventoId, tx, ct);
        var accessibleAgendaIds = agendaAccess.QueryAccessibleAgendas().Select(a => a.Id);
        var evento = await db.Eventos.ForOwner(ownerId).Include(e => e.Agenda)
            .SingleOrDefaultAsync(e => e.Id == eventoId && accessibleAgendaIds.Contains(e.AgendaId), ct)
            ?? throw new KeyNotFoundException("El evento no existe en este espacio de trabajo.");
        var movimiento = await db.Movimientos
            .SingleOrDefaultAsync(m => m.PropietarioId == ownerId && m.EventoId == eventoId && m.Id == movimientoId, ct)
            ?? throw new KeyNotFoundException("El movimiento no existe para este evento.");
        if (!movimiento.RowVersion.SequenceEqual(expectedVersion)) throw MovementConcurrencyConflict();
        if (movimiento.Anulado) throw Invalid("El movimiento ya está anulado.", "MOVIMIENTO_YA_ANULADO");

        var nuevoMontoPagado = await CalculatePaidAsync(ownerId, eventoId, ct, movimientoId);
        if (nuevoMontoPagado < 0)
            throw Invalid("La anulación dejaría el saldo pagado en negativo.", "ANULACION_SALDO_NEGATIVO", new { nuevoMontoPagado });
        if (nuevoMontoPagado > evento.MontoTotal)
            throw Invalid("La anulación dejaría el monto pagado por encima del total.", "ANULACION_EXCEDE_TOTAL", new { nuevoMontoPagado, montoTotal = evento.MontoTotal });

        var nowUtc = DateTime.UtcNow.TruncateToSeconds();
        db.Entry(movimiento).Property(m => m.RowVersion).OriginalValue = expectedVersion;
        db.Entry(evento).Property(e => e.RowVersion).OriginalValue = evento.RowVersion;
        movimiento.Anulado = true;
        movimiento.AnuladoEnUtc = nowUtc;
        movimiento.AnuladoPorUsuarioId = userId;
        movimiento.MotivoAnulacion = motivo;
        evento.MontoPagado = nuevoMontoPagado;
        evento.Estado = EventStatePolicy.AfterBalanceChange(evento.Estado, nuevoMontoPagado,
            evento.Estado == Evento.Confirmado && nuevoMontoPagado == 0 && evento.Agenda!.ExigirAnticipoParaConfirmar);
        evento.ActualizadoPorUsuarioId = userId;
        evento.FechaActualizacion = nowUtc;

        try
        {
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            await tx.RollbackAsync(ct);
            throw MovementConcurrencyConflict();
        }

    }

    private async Task<decimal> CalculatePaidAsync(int ownerId, int eventoId, CancellationToken ct, int? excludedMovimientoId = null) =>
        await db.Movimientos.AsNoTracking()
            .Where(m => m.PropietarioId == ownerId && m.EventoId == eventoId && !m.Anulado &&
                        (!excludedMovimientoId.HasValue || m.Id != excludedMovimientoId.Value))
            .SumAsync(m => m.Tipo == "Pago" ? m.MontoEquivalente : -m.MontoEquivalente, ct);

    private async Task AcquireEventoLockAsync(int ownerId, int eventoId, IDbContextTransaction tx, CancellationToken ct)
    {
        var result = await db.Database.AcquireExclusiveAppLockAsync(tx, $"evento_mov:{ownerId}:{eventoId}", 5000, ct);
        if (result < 0) throw new ServiceUnavailableException("El evento está ocupado; vuelve a intentar.", "EVENTO_OCUPADO", new { propietarioId = ownerId, eventoId });
    }

    private static EventoMovimientosResponseDto ToResponse(Evento evento, IReadOnlyList<MovimientoDto> movimientos) =>
        new(evento.Id, evento.Titulo, evento.Cliente != null ? evento.Cliente.NombreCompleto : null, evento.Estado, evento.MonedaCodigo,
            evento.ZonaHorariaIana, evento.MontoTotal, evento.MontoPagado, evento.MontoTotal - evento.MontoPagado,
            evento.HorasExtra, evento.CostoHoraExtra, Convert.ToBase64String(evento.RowVersion),
            evento.Agenda?.ExigirAnticipoParaConfirmar ?? false, movimientos);

    private static byte[] DecodeRowVersion(string? value)
    {
        try
        {
            var bytes = Convert.FromBase64String(value ?? "");
            if (bytes.Length == 0) throw new FormatException();
            return bytes;
        }
        catch (FormatException)
        {
            throw Invalid("RowVersion debe ser una cadena Base64 válida.", "ROW_VERSION_INVALIDA");
        }
    }

    private static UnprocessableEntityException Invalid(string message, string code, object? meta = null) =>
        new(message, code, meta);

    private static ConflictException EventConcurrencyConflict() =>
        new("El evento cambió desde que se consultó. Recarga e inténtalo de nuevo.", "CONCURRENCY_CONFLICT");

    private static ConflictException MovementConcurrencyConflict() =>
        new("El movimiento cambió desde que se consultó. Recarga e inténtalo de nuevo.", "CONCURRENCY_CONFLICT");
}
