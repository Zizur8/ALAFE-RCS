using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace Alafe.Api.Data.Configurations;

/// <summary>
/// Nullable counterpart of <see cref="UtcDateTimeConverter"/> for UTC instants.
/// </summary>
public sealed class NullableUtcDateTimeConverter() : ValueConverter<DateTime?, DateTime?>(
    value => value.HasValue
        ? value.Value.Kind == DateTimeKind.Utc
            ? value.Value
            : value.Value.Kind == DateTimeKind.Local
                ? value.Value.ToUniversalTime()
                : DateTime.SpecifyKind(value.Value, DateTimeKind.Utc)
        : value,
    value => value.HasValue ? DateTime.SpecifyKind(value.Value, DateTimeKind.Utc) : value);
