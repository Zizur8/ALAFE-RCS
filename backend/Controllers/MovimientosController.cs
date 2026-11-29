using Alafe.Api.DTOs.Movimientos;
using Alafe.Api.Security;
using Alafe.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Alafe.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/eventos/{eventoId:int}/movimientos")]
public sealed class MovimientosController(IMovimientoService movimientos) : ControllerBase
{
    [HttpGet, RequirePermission("eventos.consultar")]
    public async Task<ActionResult<EventoMovimientosResponseDto>> GetByEvento(int eventoId, CancellationToken ct) =>
        Ok(await movimientos.GetByEventoAsync(eventoId, ct));

    [HttpPost, RequirePermission("eventos.editar")]
    public async Task<ActionResult<EventoMovimientosResponseDto>> Create(int eventoId, CreateMovimientoRequest request, CancellationToken ct) =>
        Ok(await movimientos.CreateAsync(eventoId, request, ct));

    [HttpPost("{movimientoId:int}/anular"), RequirePermission("eventos.editar")]
    public async Task<ActionResult<EventoMovimientosResponseDto>> Anular(int eventoId, int movimientoId,
        AnularMovimientoRequest request, CancellationToken ct) =>
        Ok(await movimientos.AnularAsync(eventoId, movimientoId, request, ct));
}
