using Alafe.Api.DTOs.Eventos;
using Alafe.Api.Security;
using Alafe.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Alafe.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/eventos")]
public sealed class EventosController(IEventoService eventos) : ControllerBase
{
    [HttpGet, RequirePermission("eventos.consultar")]
    public async Task<ActionResult<IReadOnlyList<EventoResumenDto>>> Get([FromQuery] int agendaId,
        [FromQuery] DateTime desdeLocal, [FromQuery] DateTime hastaLocal, [FromQuery] bool incluirCancelados = false, CancellationToken ct = default) =>
        Ok(await eventos.GetEventosAsync(agendaId, desdeLocal, hastaLocal, incluirCancelados, ct));

    [HttpGet("{id:int}"), RequirePermission("eventos.consultar")]
    public async Task<ActionResult<EventoDetalleDto>> GetById(int id, CancellationToken ct) => Ok(await eventos.GetEventoByIdAsync(id, ct));

    [HttpPost, RequirePermission("eventos.crear")]
    public async Task<ActionResult<EventoDetalleDto>> Create(CreateEventoRequest request, CancellationToken ct)
    {
        var created = await eventos.CreateAsync(request, ct);
        return CreatedAtAction(nameof(GetById), new { id = created.Id }, created);
    }

    [HttpPut("{id:int}"), RequirePermission("eventos.editar")]
    public async Task<ActionResult<EventoDetalleDto>> Update(int id, UpdateEventoRequest request, CancellationToken ct) => Ok(await eventos.UpdateAsync(id, request, ct));

    [HttpPost("{id:int}/confirmar"), RequirePermission("eventos.editar")]
    public async Task<ActionResult<EventoDetalleDto>> Confirmar(int id, ConfirmarEventoRequest request, CancellationToken ct) => Ok(await eventos.ConfirmarAsync(id, request, ct));

    [HttpPost("{id:int}/cancelar"), RequirePermission("eventos.editar")]
    public async Task<ActionResult<EventoDetalleDto>> Cancelar(int id, CancelarEventoRequest request, CancellationToken ct) => Ok(await eventos.CancelarAsync(id, request, ct));

    [HttpPost("{id:int}/reactivar"), RequirePermission("eventos.editar")]
    public async Task<ActionResult<EventoDetalleDto>> Reactivar(int id, ReactivarEventoRequest request, CancellationToken ct) => Ok(await eventos.ReactivarAsync(id, request, ct));

    [HttpDelete("{id:int}"), RequirePermission("eventos.eliminar")]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        await eventos.DeleteAsync(id, ct);
        return NoContent();
    }
}
