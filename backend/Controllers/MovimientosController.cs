using Alafe.Api.DTOs.Movimientos;
using Alafe.Api.Security;
using Alafe.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Alafe.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/eventos/{eventoId:int}/movimientos")]
public sealed class MovimientosController(IMovimientoService movimientos, PermissionAccess permissionAccess) : ControllerBase
{
    [HttpGet, RequirePermission(MovementPermissions.Read)]
    public async Task<ActionResult<EventoMovimientosResponseDto>> GetByEvento(int eventoId, CancellationToken ct) =>
        Ok(await movimientos.GetByEventoAsync(eventoId, ct));

    [HttpPost, RequireAnyPermission(MovementPermissions.Record, MovementPermissions.Refund)]
    public async Task<ActionResult<EventoMovimientosResponseDto>> Create(int eventoId, CreateMovimientoRequest request, CancellationToken ct)
    {
        await movimientos.CreateAsync(eventoId, request, ct);
        return await ReadAfterMutationAsync(eventoId, ct);
    }

    [HttpPost("{movimientoId:int}/anular"), RequirePermission(MovementPermissions.Void)]
    public async Task<ActionResult<EventoMovimientosResponseDto>> Anular(int eventoId, int movimientoId,
        AnularMovimientoRequest request, CancellationToken ct)
    {
        await movimientos.AnularAsync(eventoId, movimientoId, request, ct);
        return await ReadAfterMutationAsync(eventoId, ct);
    }

    private async Task<ActionResult<EventoMovimientosResponseDto>> ReadAfterMutationAsync(int eventoId, CancellationToken ct)
    {
        if (!await permissionAccess.HasAsync(MovementPermissions.Read, ct)) return NoContent();
        return Ok(await movimientos.GetByEventoAsync(eventoId, ct));
    }
}
