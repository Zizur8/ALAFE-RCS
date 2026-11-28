using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace Alafe.Api.Data.Configurations;

/// <summary>
/// Stores UTC instants as SQL Server datetime2 and restores DateTimeKind.Utc on reads.
/// Unspecified values are treated as UTC; local values are converted to UTC.
/// </summary>
public sealed class UtcDateTimeConverter() : ValueConverter<DateTime, DateTime>(
    value => value.Kind == DateTimeKind.Utc
        ? value
        : value.Kind == DateTimeKind.Local
            ? value.ToUniversalTime()
            : DateTime.SpecifyKind(value, DateTimeKind.Utc),
    value => DateTime.SpecifyKind(value, DateTimeKind.Utc));
