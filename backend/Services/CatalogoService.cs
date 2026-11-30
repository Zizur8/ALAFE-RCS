using Alafe.Api.Data;
using Alafe.Api.DTOs.Catalogos;
using Microsoft.EntityFrameworkCore;

namespace Alafe.Api.Services;

public sealed class CatalogoService(AlafeDbContext db) : ICatalogoService
{
    public async Task<IReadOnlyList<PlanCatalogoDto>> GetPlanesAsync(CancellationToken ct = default) =>
        await db.Planes.AsNoTracking().Where(p => p.Activo).OrderBy(p => p.OrdenVisual)
            .Select(p => new PlanCatalogoDto(p.Id, p.Codigo, p.Nombre, p.Descripcion, p.PrecioMensual, p.MonedaCodigo,
                p.LimiteAgendas, p.LimiteUsuarios, p.IncluyeMovimientos, p.IncluyeReportes, p.IncluyeInventario)).ToListAsync(ct);

    public async Task<IReadOnlyList<PaisCatalogoDto>> GetPaisesAsync(CancellationToken ct = default) =>
        await db.Paises.AsNoTracking().Where(p => p.Activo).OrderBy(p => p.Nombre)
            .Select(p => new PaisCatalogoDto(p.Codigo, p.Nombre, p.CodigoLada, p.MonedaDefaultCodigo)).ToListAsync(ct);

    public async Task<IReadOnlyList<MonedaCatalogoDto>> GetMonedasAsync(bool soloAgenda = false, CancellationToken ct = default) =>
        await db.Monedas.AsNoTracking().Where(m => m.Activo && (!soloAgenda || m.HabilitadaEnAgenda)).OrderBy(m => m.Codigo)
            .Select(m => new MonedaCatalogoDto(m.Codigo, m.Nombre, m.Simbolo, m.HabilitadaEnAgenda, m.HabilitadaEnMovimiento)).ToListAsync(ct);
}
