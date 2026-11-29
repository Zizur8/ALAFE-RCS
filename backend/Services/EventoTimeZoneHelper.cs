using Alafe.Api.Services;

namespace Alafe.Api.Services;

public sealed record EventoHorarioConvertido(
    DateTime InicioLocal, DateTime FinLocal, DateTime FechaInicioUtc, DateTime FechaFinUtc,
    DateTime? DecoracionInicioLocal, DateTime? DecoracionInicioUtc, DateTime OcupacionInicioUtc,
    DateTime FinEfectivoLocal, DateTime OcupacionFinUtc);

/// <summary>Converts the agenda's wall-clock event times into unambiguous UTC instants.</summary>
public sealed class EventoTimeZoneHelper
{
    public DateTime ConvertirLimite(string zonaHorariaIana, DateTime local, string campo)
    {
        var zone = ResolverZona(zonaHorariaIana);
        var normalized = NormalizeLocal(local);
        return ToUtc(zone, normalized, campo, null);
    }

    public DateTime ConvertirFechaHoraLocal(string zonaHorariaIana, DateTime local, string campo, string? preferenciaDst)
    {
        var zone = ResolverZona(zonaHorariaIana);
        if (preferenciaDst is not null && preferenciaDst is not ("Antes" or "Despues"))
            throw new UnprocessableEntityException("La preferencia de desambiguación DST debe ser 'Antes' o 'Despues'.", "DESAMBIGUACION_DST_INVALIDA");
        return ToUtc(zone, NormalizeLocal(local), campo, preferenciaDst);
    }

    public TimeZoneInfo ResolverZona(string zonaHorariaIana)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(zonaHorariaIana)) throw new TimeZoneNotFoundException();
            return TimeZoneInfo.FindSystemTimeZoneById(zonaHorariaIana);
        }
        catch (Exception ex) when (ex is TimeZoneNotFoundException or InvalidTimeZoneException or ArgumentException)
        {
            throw new UnprocessableEntityException("La zona horaria IANA de la agenda no es válida.",
                "ZONA_HORARIA_INVALIDA", new { zonaHorariaIana });
        }
    }

    public EventoHorarioConvertido Convertir(
        string zonaHorariaIana,
        DateTime inicioLocal,
        DateTime finLocal,
        bool tieneDecoracion,
        DateTime? decoracionInicioLocal,
        string? desambiguacionDst,
        decimal horasExtra)
    {
        var zone = ResolverZona(zonaHorariaIana);
        if (desambiguacionDst is not null && desambiguacionDst is not ("Antes" or "Despues"))
            throw new UnprocessableEntityException("DesambiguacionDst debe ser 'Antes' o 'Despues'.", "DESAMBIGUACION_DST_INVALIDA");

        var inicio = NormalizeLocal(inicioLocal);
        var fin = NormalizeLocal(finLocal);
        var inicioUtc = ToUtc(zone, inicio, "inicioLocal", desambiguacionDst);
        var finUtc = ToUtc(zone, fin, "finLocal", desambiguacionDst);
        if (horasExtra < 0 || horasExtra % 1 != 0)
            throw new UnprocessableEntityException("Las horas extra deben ser un entero no negativo.", "HORAS_EXTRA_INVALIDAS");
        if (fin <= inicio || finUtc - inicioUtc < TimeSpan.FromHours(1))
            throw new UnprocessableEntityException("El evento debe durar al menos una hora real.", "DURACION_MINIMA",
                new { inicioLocal = inicio, finLocal = fin, duracionRealMinutos = (finUtc - inicioUtc).TotalMinutes });

        DateTime? decorLocal = null;
        DateTime? decorUtc = null;
        if (tieneDecoracion)
        {
            if (decoracionInicioLocal is null)
                throw new UnprocessableEntityException("Indica la fecha y hora de inicio de decoración.", "DECORACION_INICIO_REQUERIDA",
                    new { campo = "decoracionInicioLocal" });
            decorLocal = NormalizeLocal(decoracionInicioLocal.Value);
            decorUtc = ToUtc(zone, decorLocal.Value, "decoracionInicioLocal", desambiguacionDst);
            if (decorLocal >= inicio || decorUtc >= inicioUtc)
                throw new UnprocessableEntityException("La decoración debe comenzar antes del evento.", "DECORACION_DEBE_ANTECEDER_EVENTO",
                    new { campo = "decoracionInicioLocal" });
        }

        var effectiveEndUtc = DateTime.SpecifyKind(finUtc.AddHours((int)horasExtra), DateTimeKind.Utc);
        var effectiveEndLocal = horasExtra == 0 ? fin : NormalizeLocal(TimeZoneInfo.ConvertTimeFromUtc(effectiveEndUtc, zone));
        return new EventoHorarioConvertido(inicio, fin, inicioUtc, finUtc, decorLocal, decorUtc,
            decorUtc ?? inicioUtc, effectiveEndLocal, effectiveEndUtc);
    }

    private static DateTime NormalizeLocal(DateTime value) =>
        DateTime.SpecifyKind(value.AddTicks(-(value.Ticks % TimeSpan.TicksPerSecond)), DateTimeKind.Unspecified);

    private static DateTime ToUtc(TimeZoneInfo zone, DateTime local, string field, string? choice)
    {
        if (zone.IsInvalidTime(local))
            throw new UnprocessableEntityException("La hora local no existe debido al cambio de horario estacional.",
                "HORA_LOCAL_INEXISTENTE", new { campo = field, fechaHoraLocal = local });

        TimeSpan offset;
        if (zone.IsAmbiguousTime(local))
        {
            var options = zone.GetAmbiguousTimeOffsets(local).OrderByDescending(x => x).ToArray();
            if (choice is null)
                throw new UnprocessableEntityException("La hora local ocurre dos veces; especifica la desambiguación DST.",
                    "HORA_LOCAL_AMBIGUA", new { campo = field, fechaHoraLocal = local, offsets = options.Select(x => x.ToString()).ToArray() });
            offset = choice == "Antes" ? options[0] : options[^1];
        }
        else
        {
            offset = zone.GetUtcOffset(local);
        }

        return DateTime.SpecifyKind(new DateTimeOffset(local, offset).UtcDateTime, DateTimeKind.Utc);
    }
}
