using Alafe.Api.Data;
using Alafe.Api.Data.Extensions;
using Alafe.Api.DTOs.Movimientos;
using Alafe.Api.Models;
using Alafe.Api.Security;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Alafe.Api.Services;

public sealed class MovimientoService(
    AlafeDbContext db, ICurrentUserService currentUser, EventoTimeZoneHelper timeHelper) : IMovimientoService
{
    private int PropietarioId => currentUser.PropietarioId ?? throw new UnauthorizedAccessException("La sesión no contiene un propietario válido.");
    private int UsuarioId => currentUser.UsuarioId ?? throw new UnauthorizedAccessException("La sesión no contiene un usuario válido.");

    public async Task<EventoMovimientosResponseDto> GetByEventoAsync(int eventoId, CancellationToken ct = default)
    {
        var ownerId = PropietarioId;
        var evento = await db.Eventos.AsNoTracking().ForOwner(ownerId)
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

    public async Task<EventoMovimientosResponseDto> CreateAsync(int eventoId, CreateMovimientoRequest request, CancellationToken ct = default)
    {
        var ownerId = PropietarioId;
        var userId = UsuarioId;
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await AcquireEventoLockAsync(ownerId, eventoId, tx, ct);

        var evento = await db.Eventos.ForOwner(ownerId).Include(e => e.Agenda)
            .SingleOrDefaultAsync(e => e.Id == eventoId, ct)
            ?? throw new KeyNotFoundException("El evento no existe en este espacio de trabajo.");
        if (evento.Agenda is null) throw new KeyNotFoundException("La agenda del evento no existe en este espacio de trabajo.");

        if (!string.IsNullOrWhiteSpace(request.EventoRowVersion))
        {
            var expectedVersion = DecodeRowVersion(request.EventoRowVersion);
            if (!evento.RowVersion.SequenceEqual(expectedVersion)) throw EventConcurrencyConflict();
        }

        var tipo = request.Tipo?.Trim();
        var concepto = request.Concepto?.Trim();
        var metodo = request.MetodoPago?.Trim();
        if (tipo is not ("Pago" or "Devolucion"))
            throw Invalid("El tipo debe ser 'Pago' o 'Devolucion'.", "TIPO_MOVIMIENTO_INVALIDO");
        if (tipo == "Pago" && concepto is not ("Anticipo" or "Abono" or "Liquidacion" or "HorasExtra") ||
            tipo == "Devolucion" && concepto != "Devolucion")
            throw Invalid("El concepto no corresponde al tipo de movimiento.", "CONCEPTO_MOVIMIENTO_INVALIDO");
        if (metodo is not ("Efectivo" or "Transferencia"))
            throw Invalid("El método de pago debe ser 'Efectivo' o 'Transferencia'.", "METODO_PAGO_INVALIDO");
        if (request.MontoOriginal <= 0)
            throw Invalid("El monto original debe ser mayor que cero.", "MONTO_INVALIDO");
        if (request.Referencia?.Length > 100 || request.Notas?.Length > 300)
            throw Invalid("La referencia admite hasta 100 caracteres y las notas hasta 300.", "LONGITUD_MOVIMIENTO_INVALIDA");

        var monedaCodigo = request.MonedaCodigo?.Trim().ToUpperInvariant();
        if (string.IsNullOrWhiteSpace(monedaCodigo) || monedaCodigo.Length != 3 ||
            !await db.Monedas.AnyAsync(m => m.Codigo == monedaCodigo && m.Activo, ct))
            throw Invalid("La moneda no existe o está inactiva.", "MONEDA_INVALIDA", new { monedaCodigo });

        decimal tipoCambio;
        decimal montoEquivalente;
        if (monedaCodigo == evento.MonedaCodigo)
        {
            tipoCambio = 1.0000m;
            montoEquivalente = request.MontoOriginal;
        }
        else
        {
            if (request.TipoCambio <= 0)
                throw Invalid("El tipo de cambio debe ser mayor que cero.", "TIPO_CAMBIO_INVALIDO");
            tipoCambio = request.TipoCambio;
            try { montoEquivalente = Math.Round(request.MontoOriginal * tipoCambio, 2, MidpointRounding.AwayFromZero); }
            catch (OverflowException) { throw Invalid("El monto convertido excede el rango permitido.", "MONTO_INVALIDO"); }
        }
        if (montoEquivalente <= 0)
            throw Invalid("El monto equivalente debe ser mayor que cero.", "MONTO_INVALIDO");

        var nowUtc = TruncateToSeconds(DateTime.UtcNow);
        var zone = timeHelper.ResolverZona(evento.ZonaHorariaIana);
        DateTime fechaLocal;
        DateTime fechaUtc;
        if (request.FechaPagoLocal is null)
        {
            fechaUtc = nowUtc;
            fechaLocal = DateTime.SpecifyKind(TruncateToSeconds(TimeZoneInfo.ConvertTimeFromUtc(nowUtc, zone)), DateTimeKind.Unspecified);
        }
        else
        {
            fechaLocal = DateTime.SpecifyKind(TruncateToSeconds(request.FechaPagoLocal.Value), DateTimeKind.Unspecified);
            var fechaActualLocal = TimeZoneInfo.ConvertTimeFromUtc(nowUtc, zone).Date;
            if (fechaLocal.Date > fechaActualLocal)
                throw Invalid("La fecha del pago no puede ser posterior al día actual en la zona del evento.",
                    "FECHA_PAGO_FUTURA", new { fechaPagoLocal = fechaLocal, fechaActualLocal });
            fechaUtc = timeHelper.ConvertirFechaHoraLocal(evento.ZonaHorariaIana, fechaLocal,
                "fechaPagoLocal", request.FechaPagoAmbiguityPreference);
        }

        if (tipo == "Pago")
        {
            if (evento.Estado == Evento.Cancelado)
                throw Invalid("No se pueden registrar pagos para un evento cancelado.", "EVENTO_CANCELADO_NO_ACEPTA_PAGOS");
            if (evento.MontoPagado + montoEquivalente > evento.MontoTotal)
            {
                var saldo = evento.MontoTotal - evento.MontoPagado;
                throw Invalid("El monto excede el saldo pendiente del evento.", "MONTO_EXCEDE_SALDO", new { saldoPendiente = saldo });
            }
            if (evento.Estado == Evento.Pendiente) evento.Estado = Evento.Confirmado;
        }
        else
        {
            if (evento.Estado is not (Evento.Confirmado or Evento.Cancelado))
                throw Invalid("Las devoluciones solo se permiten en eventos confirmados o cancelados.", "DEVOLUCION_ESTADO_INVALIDO");
            if (montoEquivalente > evento.MontoPagado)
                throw Invalid("La devolución excede el monto pagado.", "DEVOLUCION_EXCEDE_PAGADO", new { montoPagado = evento.MontoPagado });
        }

        var movimiento = new Movimiento
        {
            PropietarioId = ownerId, AgendaId = evento.AgendaId, EventoId = evento.Id,
            Tipo = tipo!, Concepto = concepto!, MetodoPago = metodo!, MonedaCodigo = monedaCodigo!,
            MontoOriginal = request.MontoOriginal, TipoCambio = tipoCambio, MontoEquivalente = montoEquivalente,
            Referencia = Normalize(request.Referencia), Notas = Normalize(request.Notas),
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
            if (evento.Estado == Evento.Confirmado && evento.MontoPagado == 0 && evento.Agenda.ExigirAnticipoParaConfirmar)
                evento.Estado = Evento.Pendiente;
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            await tx.RollbackAsync(ct);
            throw EventConcurrencyConflict();
        }

        return await GetByEventoAsync(eventoId, ct);
    }

    public async Task<EventoMovimientosResponseDto> AnularAsync(int eventoId, int movimientoId,
        AnularMovimientoRequest request, CancellationToken ct = default)
    {
        var ownerId = PropietarioId;
        var userId = UsuarioId;
        var motivo = Normalize(request.Motivo);
        if (string.IsNullOrWhiteSpace(motivo) || motivo.Length > 300)
            throw Invalid("El motivo de anulación es obligatorio y admite hasta 300 caracteres.", "MOTIVO_ANULACION_INVALIDO");
        if (string.IsNullOrWhiteSpace(request.RowVersion))
            throw Invalid("RowVersion es obligatorio.", "ROW_VERSION_INVALIDA");
        var expectedVersion = DecodeRowVersion(request.RowVersion);

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await AcquireEventoLockAsync(ownerId, eventoId, tx, ct);
        var evento = await db.Eventos.ForOwner(ownerId).Include(e => e.Agenda)
            .SingleOrDefaultAsync(e => e.Id == eventoId, ct)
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

        var nowUtc = TruncateToSeconds(DateTime.UtcNow);
        db.Entry(movimiento).Property(m => m.RowVersion).OriginalValue = expectedVersion;
        db.Entry(evento).Property(e => e.RowVersion).OriginalValue = evento.RowVersion;
        movimiento.Anulado = true;
        movimiento.AnuladoEnUtc = nowUtc;
        movimiento.AnuladoPorUsuarioId = userId;
        movimiento.MotivoAnulacion = motivo;
        evento.MontoPagado = nuevoMontoPagado;
        if (evento.Estado == Evento.Confirmado && nuevoMontoPagado == 0 && evento.Agenda!.ExigirAnticipoParaConfirmar)
            evento.Estado = Evento.Pendiente;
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

        return await GetByEventoAsync(eventoId, ct);
    }

    private async Task<decimal> CalculatePaidAsync(int ownerId, int eventoId, CancellationToken ct, int? excludedMovimientoId = null) =>
        await db.Movimientos.AsNoTracking()
            .Where(m => m.PropietarioId == ownerId && m.EventoId == eventoId && !m.Anulado &&
                        (!excludedMovimientoId.HasValue || m.Id != excludedMovimientoId.Value))
            .SumAsync(m => m.Tipo == "Pago" ? m.MontoEquivalente : -m.MontoEquivalente, ct);

    private static async Task AcquireEventoLockAsync(int ownerId, int eventoId, IDbContextTransaction tx, CancellationToken ct)
    {
        var connection = tx.GetDbTransaction().Connection!;
        await using var command = connection.CreateCommand();
        command.Transaction = tx.GetDbTransaction();
        command.CommandText = "DECLARE @r int; EXEC @r = sys.sp_getapplock @Resource=@resource, @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=5000; SELECT @r;";
        var parameter = command.CreateParameter();
        parameter.ParameterName = "@resource";
        parameter.Value = $"evento_mov:{ownerId}:{eventoId}";
        command.Parameters.Add(parameter);
        var result = Convert.ToInt32(await command.ExecuteScalarAsync(ct));
        if (result < 0) throw new ServiceUnavailableException("El evento está ocupado; vuelve a intentar.", "EVENTO_OCUPADO", new { propietarioId = ownerId, eventoId });
    }

    private static EventoMovimientosResponseDto ToResponse(Evento evento, IReadOnlyList<MovimientoDto> movimientos) =>
        new(evento.Id, evento.Titulo, evento.Cliente?.NombreCompleto ?? "", evento.Estado, evento.MonedaCodigo,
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

    private static DateTime TruncateToSeconds(DateTime value) =>
        value.AddTicks(-(value.Ticks % TimeSpan.TicksPerSecond));

    private static string? Normalize(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static UnprocessableEntityException Invalid(string message, string code, object? meta = null) =>
        new(message, code, meta);

    private static ConflictException EventConcurrencyConflict() =>
        new("El evento cambió desde que se consultó. Recarga e inténtalo de nuevo.", "CONCURRENCY_CONFLICT");

    private static ConflictException MovementConcurrencyConflict() =>
        new("El movimiento cambió desde que se consultó. Recarga e inténtalo de nuevo.", "CONCURRENCY_CONFLICT");
}
