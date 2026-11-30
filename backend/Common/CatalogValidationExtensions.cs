using Alafe.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Alafe.Api.Common;

public static class CatalogValidationExtensions
{
    public static async Task EnsurePhoneCountryAsync(this AlafeDbContext db, string code, CancellationToken ct = default)
    {
        var country = await db.Paises.AsNoTracking().SingleOrDefaultAsync(p => p.Codigo == code, ct)
            ?? throw new ArgumentException("El país del teléfono no existe.");
        if (!country.Activo) throw new ArgumentException("El país del teléfono no está activo.");
    }
}
