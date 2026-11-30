namespace Alafe.Api.Models;

public sealed class Evento
{
    public const string Pendiente = "Pendiente";
    public const string Confirmado = "Confirmado";
    public const string Cancelado = "Cancelado";
    public int Id { get; set; }
    public int PropietarioId { get; set; }
    public int AgendaId { get; set; }
    public int? ClienteId { get; set; }
    public string Titulo { get; set; } = "";
    public string Estado { get; set; } = Pendiente;
    public bool EsEventoEspecial { get; set; }
    public string ZonaHorariaIana { get; set; } = "America/Matamoros";
    public DateTime InicioLocal { get; set; }
    public DateTime FinLocal { get; set; }
    public DateTime FinEfectivoLocal { get; set; }
    public DateTime FechaInicioUtc { get; set; }
    public DateTime FechaFinUtc { get; set; }
    public bool TieneDecoracion { get; set; }
    public DateTime? DecoracionInicioLocal { get; set; }
    public DateTime? DecoracionInicioUtc { get; set; }
    public DateTime OcupacionInicioUtc { get; set; }
    public DateTime OcupacionFinUtc { get; set; }
    // dbo.Monedas is keyed by Codigo (char(3)); it has no integer Id.
    public string MonedaCodigo { get; set; } = "MXN";
    public decimal CostoBase { get; set; }
    public decimal HorasExtra { get; set; }
    public decimal CostoHoraExtra { get; set; }
    public decimal MontoTotal { get; set; }
    public decimal AnticipoMonto { get; set; }
    public string? AnticipoMonedaCodigo { get; set; }
    public decimal? AnticipoTipoCambio { get; set; }
    public decimal MontoPagado { get; set; }
    public string? Notas { get; set; }
    public int CreadoPorUsuarioId { get; set; }
    public int? ActualizadoPorUsuarioId { get; set; }
    public int? CanceladoPorUsuarioId { get; set; }
    public DateTime? CanceladoEnUtc { get; set; }
    public string? MotivoCancelacion { get; set; }
    public DateTime FechaCreacion { get; set; }
    public DateTime? FechaActualizacion { get; set; }
    public byte[] RowVersion { get; set; } = [];
    public Agenda? Agenda { get; set; }
    public Cliente? Cliente { get; set; }
    public Moneda? Moneda { get; set; }
    public Moneda? AnticipoMoneda { get; set; }
}
