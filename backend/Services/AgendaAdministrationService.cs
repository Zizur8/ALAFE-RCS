using System.Data;
using Alafe.Api.Data;
using Alafe.Api.Data.Extensions;
using Alafe.Api.DTOs.Configuracion;
using Alafe.Api.Models;
using Alafe.Api.Security;
using Alafe.Api.Services.Rules;
using Microsoft.EntityFrameworkCore;

namespace Alafe.Api.Services;

public sealed class AgendaAdministrationService(AlafeDbContext db, ICurrentUserService currentUser) : IAgendaAdministrationService
{
    public async Task<IReadOnlyList<AgendaConfigDto>> GetAgendasAsync(CancellationToken cancellationToken = default)
    {
        var ownerId = OwnerId;
        var agendas = await db.Agendas.AsNoTracking().ForOwner(ownerId)
            .OrderBy(a => a.Id).ToListAsync(cancellationToken);
        return agendas.Select(ToDto).ToList();
    }

    public async Task<AgendaConfigDto> CreateAgendaAsync(GuardarAgendaRequest request, CancellationToken cancellationToken = default)
    {
        var ownerId = OwnerId;
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
        await EnsureAgendaCapacityAsync(ownerId, cancellationToken);
        var defaultCurrency = await db.ConfiguracionesPropietario.AsNoTracking()
            .Where(x => x.PropietarioId == ownerId)
            .Select(x => x.MonedaPredeterminadaCodigo)
            .SingleOrDefaultAsync(cancellationToken) ?? "MXN";
        var normalized = await ValidateAgendaRequestAsync(request, defaultCurrency, cancellationToken);
        if (await db.Agendas.ForOwner(ownerId).AnyAsync(a => a.Nombre == normalized.Nombre, cancellationToken))
            throw new ConflictException("Ya existe una agenda con ese nombre en este espacio de trabajo.");
        var now = DateTime.UtcNow;
        var agenda = new Agenda
        {
            PropietarioId = ownerId,
            Nombre = normalized.Nombre,
            NombreComercial = normalized.Nombre,
            MonedaCodigo = normalized.MonedaCodigo,
            ZonaHoraria = normalized.ZonaHoraria,
            NombreEventoDefault = normalized.NombreEventoDefault,
            HoraAperturaDefault = normalized.HoraApertura,
            HoraCierreDefault = normalized.HoraCierre,
            TelefonoPaisCodigo = normalized.TelefonoPaisCodigo,
            TelefonoContacto = normalized.TelefonoContacto,
            DireccionNegocio = Clean(request.DireccionNegocio),
            MostrarNotaGeneral = request.MostrarNotaGeneral,
            NotaGeneral = Clean(request.NotaGeneral),
            NotaGeneralActualizadaEn = string.IsNullOrWhiteSpace(request.NotaGeneral) ? null : now,
            NotaGeneralUsuarioId = string.IsNullOrWhiteSpace(request.NotaGeneral) ? null : UserId,
            Activo = request.Activo,
            FechaCreacion = now
        };
        agenda.HorariosDefault = AgendaHorarioDefault.CrearDefaults(agenda, request.HoraAperturaDefault?.ToTimeSpan(), request.HoraCierreDefault?.ToTimeSpan());
        db.Agendas.Add(agenda);
        await db.SaveChangesAsync(cancellationToken);
        if (!currentUser.EsPropietario)
        {
            db.UsuarioAgendas.Add(new UsuarioAgenda { UsuarioId = UserId, AgendaId = agenda.Id, FechaAsignacion = now });
            await db.SaveChangesAsync(cancellationToken);
        }
        await tx.CommitAsync(cancellationToken);
        return ToDto(agenda);
    }

    public async Task<AgendaConfigDto> UpdateAgendaAsync(int agendaId, GuardarAgendaRequest request, CancellationToken cancellationToken = default)
    {
        var ownerId = OwnerId;
        var agenda = await db.Agendas.ForOwner(ownerId).SingleOrDefaultAsync(a => a.Id == agendaId, cancellationToken)
            ?? throw new KeyNotFoundException("La agenda no existe en este espacio de trabajo.");
        var oldNote = agenda.NotaGeneral;
        var normalized = await ValidateAgendaRequestAsync(request, agenda.MonedaCodigo, cancellationToken, agenda);
        if (await db.Agendas.ForOwner(ownerId).AnyAsync(a => a.Id != agendaId && a.Nombre == normalized.Nombre, cancellationToken))
            throw new ConflictException("Ya existe una agenda con ese nombre en este espacio de trabajo.");

        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
        if (agenda.Activo && !request.Activo)
        {
            var activeCount = await db.Agendas.ForOwner(ownerId).CountAsync(a => a.Activo, cancellationToken);
            if (activeCount <= 1) throw new ArgumentException("No se puede desactivar la última agenda activa del espacio de trabajo.");
        }
        if (!agenda.Activo && request.Activo) await EnsureAgendaCapacityAsync(ownerId, cancellationToken);

        agenda.Nombre = normalized.Nombre;
        agenda.NombreComercial = normalized.Nombre;
        agenda.MonedaCodigo = normalized.MonedaCodigo;
        agenda.ZonaHoraria = normalized.ZonaHoraria;
        agenda.NombreEventoDefault = normalized.NombreEventoDefault;
        agenda.HoraAperturaDefault = normalized.HoraApertura;
        agenda.HoraCierreDefault = normalized.HoraCierre;
        agenda.TelefonoPaisCodigo = normalized.TelefonoPaisCodigo;
        agenda.TelefonoContacto = normalized.TelefonoContacto;
        agenda.DireccionNegocio = Clean(request.DireccionNegocio);
        agenda.MostrarNotaGeneral = request.MostrarNotaGeneral;
        agenda.NotaGeneral = Clean(request.NotaGeneral);
        agenda.Activo = request.Activo;
        if (!string.Equals(oldNote, agenda.NotaGeneral, StringComparison.Ordinal))
        {
            agenda.NotaGeneralActualizadaEn = DateTime.UtcNow;
            agenda.NotaGeneralUsuarioId = UserId;
        }
        agenda.FechaActualizacion = DateTime.UtcNow;
        await db.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);
        return ToDto(agenda);
    }

    private int OwnerId => currentUser.PropietarioId ?? throw new UnauthorizedAccessException("La sesión no contiene un propietario válido.");
    private int UserId => currentUser.UsuarioId ?? throw new UnauthorizedAccessException("La sesión no contiene un usuario válido.");

    private async Task EnsureAgendaCapacityAsync(int ownerId, CancellationToken ct)
    {
        var limit = await db.Propietarios.AsNoTracking().Where(p => p.Id == ownerId)
            .Select(p => p.Plan!.LimiteAgendas).SingleOrDefaultAsync(ct);
        if (limit is null) return;
        var count = await db.Agendas.ForOwner(ownerId).CountAsync(a => a.Activo, ct);
        if (count >= limit.Value) throw new ConflictException("Has alcanzado el límite de agendas de tu plan.");
    }

    private async Task<(string Nombre, string MonedaCodigo, string ZonaHoraria, string NombreEventoDefault,
        TimeSpan HoraApertura, TimeSpan HoraCierre, string? TelefonoPaisCodigo, string? TelefonoContacto)> ValidateAgendaRequestAsync(
        GuardarAgendaRequest request, string fallbackCurrency, CancellationToken ct, Agenda? existing = null)
    {
        if (request.NotaGeneral?.Length > 500) throw new ArgumentException("NotaGeneral no puede superar 500 caracteres.");
        var moneda = (request.MonedaCodigo ?? fallbackCurrency).Trim().ToUpperInvariant();
        if (!await db.Monedas.AnyAsync(m => m.Codigo == moneda && m.Activo && m.HabilitadaEnAgenda, ct))
            throw new ArgumentException("La moneda debe estar activa y habilitada para agendas.");
        var zone = request.ZonaHoraria.Trim();
        if (!TimeZoneInfo.TryFindSystemTimeZoneById(zone, out _)) throw new ArgumentException("La zona horaria indicada no es válida.");
        var opening = (request.HoraAperturaDefault ?? new TimeOnly(9, 0)).ToTimeSpan();
        var closing = (request.HoraCierreDefault ?? new TimeOnly(22, 0)).ToTimeSpan();
        if (closing <= opening) throw new ArgumentException("La hora de cierre debe ser posterior a la hora de apertura.");

        var (phoneCountry, phone) = ContactPhoneRules.ResolveAgendaPair(
            request.TelefonoPaisCodigo, request.TelefonoContacto, existing?.TelefonoPaisCodigo, existing?.TelefonoContacto);
        if (request.TelefonoContacto is not null && phone is not null) phone = ContactPhoneRules.NormalizeRequired(phone);
        if (phoneCountry is not null) await EnsureActiveCountryAsync(phoneCountry, ct);
        return (request.Nombre.Trim(), moneda, zone, request.NombreEventoDefault.Trim(), opening, closing, phoneCountry, phone);
    }

    private async Task EnsureActiveCountryAsync(string code, CancellationToken ct)
    {
        var country = await db.Paises.AsNoTracking().SingleOrDefaultAsync(p => p.Codigo == code, ct)
            ?? throw new KeyNotFoundException("El país indicado no existe.");
        if (!country.Activo) throw new ArgumentException("El país indicado no está activo.");
    }

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static AgendaConfigDto ToDto(Agenda agenda) => new(agenda.Id, agenda.Nombre, agenda.MonedaCodigo, agenda.ZonaHoraria,
        agenda.NombreEventoDefault, TimeOnly.FromTimeSpan(agenda.HoraAperturaDefault), TimeOnly.FromTimeSpan(agenda.HoraCierreDefault),
        agenda.TelefonoPaisCodigo, agenda.TelefonoContacto, agenda.DireccionNegocio, agenda.MostrarNotaGeneral,
        agenda.NotaGeneral, agenda.Activo);
}
