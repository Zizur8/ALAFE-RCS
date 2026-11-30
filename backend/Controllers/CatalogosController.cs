using Alafe.Api.DTOs.Catalogos;
using Alafe.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Alafe.Api.Controllers;

[ApiController]
[Route("api/catalogos")]
[AllowAnonymous]
public sealed class CatalogosController(ICatalogoService catalogos) : ControllerBase
{
    [HttpGet("planes")]
    public async Task<ActionResult<IReadOnlyList<PlanCatalogoDto>>> Planes(CancellationToken ct) =>
        Ok(await catalogos.GetPlanesAsync(ct));

    [HttpGet("paises")]
    public async Task<ActionResult<IReadOnlyList<PaisCatalogoDto>>> Paises(CancellationToken ct) =>
        Ok(await catalogos.GetPaisesAsync(ct));

    [HttpGet("monedas")]
    public async Task<ActionResult<IReadOnlyList<MonedaCatalogoDto>>> Monedas([FromQuery] bool soloAgenda = false, CancellationToken ct = default) =>
        Ok(await catalogos.GetMonedasAsync(soloAgenda, ct));
}
