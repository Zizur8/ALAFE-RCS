namespace Alafe.Api.Models;

public sealed class Movimiento
{
    public int Id { get; set; }
    public int PropietarioId { get; set; }
    public int AgendaId { get; set; }
    public int EventoId { get; set; }
    public string Tipo { get; set; } = "";
    public string Concepto { get; set; } = "";
    public string MetodoPago { get; set; } = "";
    public string MonedaCodigo { get; set; } = "";
    public decimal MontoOriginal { get; set; }
    public decimal TipoCambio { get; set; } = 1.0000m;
    public decimal MontoEquivalente { get; set; }
    public string? Referencia { get; set; }
    public string? Notas { get; set; }
    public DateTime FechaPagoLocal { get; set; }
    public DateTime FechaPagoUtc { get; set; }
    public DateTime FechaRegistroUtc { get; set; }
    public int RegistradoPorUsuarioId { get; set; }
    public bool Anulado { get; set; }
    public DateTime? AnuladoEnUtc { get; set; }
    public int? AnuladoPorUsuarioId { get; set; }
    public string? MotivoAnulacion { get; set; }
    public byte[] RowVersion { get; set; } = [];

    public Propietario? Propietario { get; set; }
    public Agenda? Agenda { get; set; }
    public Evento? Evento { get; set; }
    public Moneda? Moneda { get; set; }
    public Usuario? RegistradoPorUsuario { get; set; }
    public Usuario? AnuladoPorUsuario { get; set; }
}
