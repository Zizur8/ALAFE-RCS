namespace Alafe.Api.Common;

public static class StringExtensions
{
    public static string? NormalizeOptional(this string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
