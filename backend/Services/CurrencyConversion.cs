namespace Alafe.Api.Services;

public static class CurrencyConversion
{
    public static (decimal TipoCambio, decimal MontoEquivalente) Convertir(
        decimal montoOriginal, string monedaMovimiento, string monedaAgenda, decimal tipoCambio)
    {
        if (monedaMovimiento == monedaAgenda)
            return (1.0000m, Math.Round(montoOriginal, 2, MidpointRounding.AwayFromZero));
        if (tipoCambio <= 0)
            throw new ArgumentOutOfRangeException(nameof(tipoCambio), "El tipo de cambio debe ser mayor que cero.");

        var montoConvertido = monedaAgenda == "USD" && monedaMovimiento == "MXN"
            ? montoOriginal / tipoCambio
            : montoOriginal * tipoCambio;
        return (tipoCambio, Math.Round(montoConvertido, 2, MidpointRounding.AwayFromZero));
    }
}
