using Alafe.Api.DTOs.Catalogos;

namespace Alafe.Api.Services;

public interface ICatalogoService
{
    Task<IReadOnlyList<PlanCatalogoDto>> GetPlanesAsync(CancellationToken ct = default);
    Task<IReadOnlyList<PaisCatalogoDto>> GetPaisesAsync(CancellationToken ct = default);
    Task<IReadOnlyList<MonedaCatalogoDto>> GetMonedasAsync(bool soloAgenda = false, CancellationToken ct = default);
}
