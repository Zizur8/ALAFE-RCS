using Alafe.Api.DTOs.Movimientos;

namespace Alafe.Api.Services;

public interface IMovimientoService
{
    Task<EventoMovimientosResponseDto> GetByEventoAsync(int eventoId, CancellationToken ct = default);
    Task<EventoMovimientosResponseDto> CreateAsync(int eventoId, CreateMovimientoRequest request, CancellationToken ct = default);
    Task<EventoMovimientosResponseDto> AnularAsync(int eventoId, int movimientoId, AnularMovimientoRequest request, CancellationToken ct = default);
}
