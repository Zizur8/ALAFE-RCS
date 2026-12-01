using Alafe.Api.Common;

namespace Alafe.Api.Services.Rules;

internal static class PaymentRules
{
    internal static (string Tipo, string Concepto, string Metodo) NormalizeMovement(string? rawTipo, string? rawConcepto, string? rawMetodo)
    {
        var tipo = rawTipo?.Trim();
        var concepto = rawConcepto?.Trim();
        var metodo = rawMetodo?.Trim();
        if (tipo is not ("Pago" or "Devolucion"))
            throw Invalid("El tipo debe ser 'Pago' o 'Devolucion'.", "TIPO_MOVIMIENTO_INVALIDO");
        if (tipo == "Pago" && concepto is not ("Anticipo" or "Abono" or "Liquidacion" or "HorasExtra") ||
            tipo == "Devolucion" && concepto != "Devolucion")
            throw Invalid("El concepto no corresponde al tipo de movimiento.", "CONCEPTO_MOVIMIENTO_INVALIDO");
        if (metodo is not ("Efectivo" or "Transferencia"))
            throw Invalid("El método de pago debe ser 'Efectivo' o 'Transferencia'.", "METODO_PAGO_INVALIDO");
        return (tipo, concepto!, metodo);
    }

    internal static string NormalizeAdvanceMethod(string? raw)
    {
        var method = raw?.Trim() ?? "Efectivo";
        if (method is not ("Efectivo" or "Transferencia"))
            throw Invalid("El método de pago del anticipo debe ser 'Efectivo' o 'Transferencia'.", "METODO_PAGO_INVALIDO");
        return method;
    }

    internal static string? NormalizeCurrency(string? code) => code?.Trim().ToUpperInvariant();

    internal static string NormalizeAdvanceCurrency(string? code, string fallback) =>
        string.IsNullOrWhiteSpace(code) ? fallback : code.Trim().ToUpperInvariant();

    internal static void ValidateMovementAmounts(decimal amount, decimal rate)
    {
        MoneyRules.Amount(amount, "MontoOriginal");
        MoneyRules.ExchangeRate(rate, "TipoCambio");
        if (amount <= 0) throw Invalid("El monto original debe ser mayor que cero.", "MONTO_INVALIDO");
    }

    internal static (decimal Paid, decimal? Rate) ConvertAdvance(decimal amount, string code, string currency, decimal? requestedRate, decimal total)
    {
        decimal? rate = null;
        if (code != currency)
        {
            if (requestedRate is null or <= 0) throw Invalid("El tipo de cambio debe ser mayor que cero.", "TIPO_CAMBIO_INVALIDO");
            rate = requestedRate;
        }
        var conversion = CurrencyConversion.Convertir(amount, code, currency, rate ?? 1.0000m);
        var paid = MoneyRules.Amount(conversion.MontoEquivalente, "MontoEquivalente");
        if (paid > total) throw Invalid("El anticipo convertido supera el total del evento.", "ANTICIPO_SUPERA_TOTAL");
        return (paid, rate);
    }

    internal static (decimal Rate, decimal Equivalent) ConvertMovement(decimal amount, string code, string currency, decimal rate)
    {
        decimal equivalent;
        decimal convertedRate;
        try
        {
            var conversion = CurrencyConversion.Convertir(amount, code, currency, rate);
            convertedRate = conversion.TipoCambio;
            equivalent = MoneyRules.Amount(conversion.MontoEquivalente, "MontoEquivalente");
        }
        catch (OverflowException) { throw Invalid("El monto convertido excede el rango permitido.", "MONTO_INVALIDO"); }
        if (equivalent <= 0) throw Invalid("El monto equivalente debe ser mayor que cero.", "MONTO_INVALIDO");
        return (convertedRate, equivalent);
    }

    internal static (DateTime Local, DateTime Utc) PaymentDate(DateTime? supplied, DateTime nowUtc, string zoneId,
        string field, string? preference, EventoTimeZoneHelper helper, bool isAdvance)
    {
        var zone = helper.ResolverZona(zoneId);
        if (supplied is null)
        {
            var utc = nowUtc.TruncateToSeconds();
            return (DateTime.SpecifyKind(TimeZoneInfo.ConvertTimeFromUtc(utc, zone).TruncateToSeconds(), DateTimeKind.Unspecified), utc);
        }
        var local = DateTime.SpecifyKind(supplied.Value.TruncateToSeconds(), DateTimeKind.Unspecified);
        var today = TimeZoneInfo.ConvertTimeFromUtc(nowUtc, zone).Date;
        if (local.Date > today)
            throw Invalid(isAdvance ? "La fecha del anticipo no puede ser posterior al día actual en la zona del evento." : "La fecha del pago no puede ser posterior al día actual en la zona del evento.",
                "FECHA_PAGO_FUTURA", new { fechaPagoLocal = local, fechaActualLocal = today });
        return (local, helper.ConvertirFechaHoraLocal(zoneId, local, field, preference));
    }

    internal static void ValidateMovementLimit(string tipo, decimal amount, decimal paid, decimal total)
    {
        if (tipo == "Pago" && paid + amount > total)
            throw Invalid("El monto excede el saldo pendiente del evento.", "MONTO_EXCEDE_SALDO", new { saldoPendiente = total - paid });
        if (tipo == "Devolucion" && amount > paid)
            throw Invalid("La devolución excede el monto pagado.", "DEVOLUCION_EXCEDE_PAGADO", new { montoPagado = paid });
    }

    private static UnprocessableEntityException Invalid(string message, string code, object? meta = null) => new(message, code, meta);
}
