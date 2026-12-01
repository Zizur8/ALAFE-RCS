namespace Alafe.Api.Services.Rules;

internal static class ContactPhoneRules
{
    // Null request fields retain existing values; an explicitly blank phone clears the pair.
    internal static (string? Country, string? Phone) ResolveAgendaPair(
        string? requestedCountry, string? requestedPhone, string? existingCountry = null, string? existingPhone = null)
    {
        if (requestedPhone is not null && string.IsNullOrWhiteSpace(requestedPhone))
            return (null, null);

        var country = requestedCountry is null ? existingCountry :
            (string.IsNullOrWhiteSpace(requestedCountry) ? null : requestedCountry.Trim().ToUpperInvariant());
        var phone = requestedPhone is null ? existingPhone : requestedPhone.Trim();
        if ((country is null) != (phone is null))
            throw new UnprocessableEntityException("El país y el teléfono de contacto deben configurarse juntos.", "TELEFONO_PAR_INCOMPLETO");
        return (country, phone);
    }

    internal static string NormalizeRequired(string phone)
    {
        var digits = new string(phone.Where(char.IsDigit).ToArray());
        if (digits.Length is < 10 or > 15) throw new ArgumentException("El teléfono debe contener entre 10 y 15 dígitos.");
        return digits;
    }
}
