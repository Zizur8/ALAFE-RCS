namespace Alafe.Api.DTOs.Movimientos;

public sealed record MovimientoDto(
    int Id, int EventoId, string Tipo, string Concepto, string MetodoPago,
    string MonedaCodigo, decimal MontoOriginal, decimal TipoCambio, decimal MontoEquivalente,
    string? Referencia, string? Notas, DateTime FechaPagoLocal, DateTime FechaPagoUtc,
    DateTime FechaRegistroUtc, int RegistradoPorUsuarioId, string RegistradoPorNombre,
    bool Anulado, DateTime? AnuladoEnUtc, int? AnuladoPorUsuarioId, string? AnuladoPorNombre,
    string? MotivoAnulacion, string RowVersion);

public sealed record EventoMovimientosResponseDto(
    int EventoId, string Titulo, string? ClienteNombre, string Estado, string MonedaCodigo,
    string ZonaHorariaIana, decimal MontoTotal, decimal MontoPagado, decimal SaldoPendiente,
    decimal HorasExtra, decimal CostoHoraExtra, string EventoRowVersion,
    bool ExigirAnticipoParaConfirmar, IReadOnlyList<MovimientoDto> Movimientos);

public sealed record CreateMovimientoRequest(
    string Tipo, string Concepto, string MetodoPago, string MonedaCodigo,
    decimal MontoOriginal, decimal TipoCambio, string? Referencia, string? Notas,
    DateTime? FechaPagoLocal, string? FechaPagoAmbiguityPreference, string EventoRowVersion);

public sealed record AnularMovimientoRequest(string Motivo, string RowVersion);
