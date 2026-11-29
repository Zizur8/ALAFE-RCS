using System.ComponentModel.DataAnnotations;

namespace Alafe.Api.DTOs.Eventos;

public sealed record EventoResumenDto(
    int Id, int AgendaId, string Titulo, string Estado, bool EsEventoEspecial,
    DateTime InicioLocal, DateTime FinLocal, bool TieneDecoracion,
    DateTime? DecoracionInicioLocal, DateTime FinEfectivoLocal, DateTime OcupacionFinUtc, decimal HorasExtra,
    string MonedaCodigo, decimal MontoTotal, decimal MontoPagado, decimal SaldoPendiente, string? Notas, string ClienteNombre);

public sealed record EventoDetalleDto(
    int Id, int AgendaId, int ClienteId, string ClienteNombre, string? ClienteTelefono,
    string Titulo, string Estado, bool EsEventoEspecial, string ZonaHorariaIana,
    DateTime InicioLocal, DateTime FinLocal, DateTime FinEfectivoLocal, DateTime FechaInicioUtc, DateTime FechaFinUtc,
    bool TieneDecoracion, DateTime? DecoracionInicioLocal, DateTime? DecoracionInicioUtc,
    DateTime OcupacionInicioUtc, DateTime OcupacionFinUtc, string MonedaCodigo, decimal CostoBase, decimal HorasExtra,
    decimal CostoHoraExtra, decimal MontoTotal, decimal AnticipoMonto,
    string? AnticipoMonedaCodigo, decimal? AnticipoTipoCambio, decimal MontoPagado,
    decimal SaldoPendiente, string? Notas, int CreadoPorUsuarioId, int? ActualizadoPorUsuarioId,
    int? CanceladoPorUsuarioId, DateTime? CanceladoEnUtc, string? MotivoCancelacion,
    DateTime FechaCreacion, DateTime? FechaActualizacion, string RowVersion);

public abstract class EventoEditableRequest
{
    [Range(1, int.MaxValue)] public int ClienteId { get; init; }
    [Required, StringLength(200, MinimumLength = 1)] public string Titulo { get; init; } = "";
    public bool EsEventoEspecial { get; init; }
    public DateTime InicioLocal { get; init; }
    public DateTime FinLocal { get; init; }
    public bool TieneDecoracion { get; init; }
    public DateTime? DecoracionInicioLocal { get; init; }
    [RegularExpression("^(Antes|Despues)$")] public string? DesambiguacionDst { get; init; }
    [Range(typeof(decimal), "0", "9999999999.99")] public decimal CostoBase { get; init; }
    [Range(typeof(decimal), "0", "999.99")] public decimal HorasExtra { get; init; }
    [Range(typeof(decimal), "0", "9999999999.99")] public decimal CostoHoraExtra { get; init; }
    [Range(typeof(decimal), "0", "9999999999.99")] public decimal AnticipoMonto { get; init; }
    [StringLength(3, MinimumLength = 3)] public string? AnticipoMonedaCodigo { get; init; }
    [Range(typeof(decimal), "0.0001", "999999.9999")] public decimal? AnticipoTipoCambio { get; init; }
    [RegularExpression("^(Pendiente|Confirmado)$")] public string? Estado { get; init; }
    [StringLength(1000)] public string? Notas { get; init; }
}

public sealed class CreateEventoRequest : EventoEditableRequest
{
    [Range(1, int.MaxValue)] public int AgendaId { get; init; }
    [RegularExpression("^(Efectivo|Transferencia)$")] public string? AnticipoMetodoPago { get; init; }
    [StringLength(100)] public string? AnticipoReferencia { get; init; }
    public DateTime? AnticipoFechaPagoLocal { get; init; }
    [RegularExpression("^(Antes|Despues)$")] public string? AnticipoFechaPagoAmbiguityPreference { get; init; }
}

public sealed class UpdateEventoRequest : EventoEditableRequest
{
    [Required] public string RowVersion { get; init; } = "";
}

public sealed record ConfirmarEventoRequest([Required] string RowVersion);
public sealed record CancelarEventoRequest(string? MotivoCancelacion, [Required] string RowVersion);
public sealed record ReactivarEventoRequest(string? EstadoDestino, [Required] string RowVersion);
