using Alafe.Api.DTOs.Movimientos;

namespace Alafe.Api.Services;

public interface IMovimientoService
{
    Task<EventoMovimientosResponseDto> GetByEventoAsync(int eventoId, CancellationToken ct = default);
    Task CreateAsync(int eventoId, CreateMovimientoRequest request, CancellationToken ct = default);
    Task AnularAsync(int eventoId, int movimientoId, AnularMovimientoRequest request, CancellationToken ct = default);
}
