using Alafe.Api.DTOs.Eventos;

namespace Alafe.Api.Services;

public interface IEventoService
{
    Task<IReadOnlyList<EventoResumenDto>> GetEventosAsync(int agendaId, DateTime desdeLocal, DateTime hastaLocal, bool incluirCancelados, CancellationToken ct = default);
    Task<EventoDetalleDto> GetEventoByIdAsync(int id, CancellationToken ct = default);
    Task<EventoDetalleDto> CreateAsync(CreateEventoRequest request, CancellationToken ct = default);
    Task<EventoDetalleDto> UpdateAsync(int id, UpdateEventoRequest request, CancellationToken ct = default);
    Task<EventoDetalleDto> ConfirmarAsync(int id, ConfirmarEventoRequest request, CancellationToken ct = default);
    Task<EventoDetalleDto> CancelarAsync(int id, CancelarEventoRequest request, CancellationToken ct = default);
    Task<EventoDetalleDto> ReactivarAsync(int id, ReactivarEventoRequest request, CancellationToken ct = default);
    Task DeleteAsync(int id, CancellationToken ct = default);
}
