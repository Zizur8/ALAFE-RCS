using System.ComponentModel.DataAnnotations;

namespace Alafe.Api.DTOs.Configuracion;

public sealed record ConfiguracionPropietarioDto(int PropietarioId, string MonedaPredeterminadaCodigo,
    decimal TipoCambioUsdMxn, string FormatoFecha, bool MostrarFinesDeSemanaPrimero, DateTime FechaActualizacion);

public sealed class ActualizarConfiguracionPropietarioRequest
{
    public string MonedaPredeterminadaCodigo { get; init; } = "";
    public decimal? TipoCambioUsdMxn { get; init; }
    public string FormatoFecha { get; init; } = "";
    public bool MostrarFinesDeSemanaPrimero { get; init; }
}

public sealed record ConfiguracionOperativaAgendaDto(int Id, string Nombre, string? NombreComercial,
    string MonedaCodigo, string ZonaHoraria, string NombreEventoDefault,
    bool ExigirAnticipoParaConfirmar, bool PermitirTraslapes,
    string? NotaGeneral, bool MostrarNotaGeneral, IReadOnlyList<AgendaHorarioDefaultDto> HorariosPorDia,
    string? TelefonoPaisCodigo, string? TelefonoContacto, string? DireccionNegocio);

public sealed record AgendaHorarioDefaultDto(byte DiaSemana, bool Activo, string HoraInicio, string HoraFin);

public sealed class ActualizarAgendaHorarioDefaultRequest
{
    public byte DiaSemana { get; init; }
    public bool Activo { get; init; }
    public string HoraInicio { get; init; } = "";
    public string HoraFin { get; init; } = "";
}

public sealed class ActualizarConfiguracionOperativaAgendaRequest
{
    public string? Nombre { get; init; }
    public string? TelefonoPaisCodigo { get; init; }
    public string? TelefonoContacto { get; init; }
    public string? DireccionNegocio { get; init; }
    public string? NombreComercial { get; init; }
    public string? NombreEventoDefault { get; init; }
    public string MonedaCodigo { get; init; } = "";
    public string ZonaHoraria { get; init; } = "";
    public bool ExigirAnticipoParaConfirmar { get; init; }
    public bool PermitirTraslapes { get; init; }
    [StringLength(500)] public string? NotaGeneral { get; init; }
    public bool MostrarNotaGeneral { get; init; }
    public List<ActualizarAgendaHorarioDefaultRequest> HorariosPorDia { get; init; } = [];
}
