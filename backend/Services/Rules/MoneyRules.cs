namespace Alafe.Api.Services.Rules;

/// <summary>Valida importes antes de calcular y antes de persistir en SQL Server.</summary>
internal static class MoneyRules
{
    internal const decimal MaxAmount = 9_999_999_999.99m;
    internal const decimal MaxExchangeRate = 999_999.9999m;

    internal static decimal Amount(decimal value, string field)
    {
        if (value < 0 || value > MaxAmount || value != decimal.Round(value, 2))
            throw new UnprocessableEntityException(
                $"{field} debe estar entre 0 y {MaxAmount} y tener como máximo 2 decimales.",
                "MONTO_INVALIDO", new { campo = field });
        return value;
    }

    internal static decimal ExchangeRate(decimal value, string field)
    {
        if (value <= 0 || value > MaxExchangeRate || value != decimal.Round(value, 4))
            throw new UnprocessableEntityException(
                $"{field} debe ser mayor que cero, no superar {MaxExchangeRate} y tener como máximo 4 decimales.",
                "TIPO_CAMBIO_INVALIDO", new { campo = field });
        return value;
    }
}
