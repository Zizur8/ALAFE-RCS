using Alafe.Api.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Alafe.Api.Data.Configurations;

public sealed class PropietarioUtcTimestampConfiguration : IEntityTypeConfiguration<Propietario>
{
    public void Configure(EntityTypeBuilder<Propietario> builder)
    {
        builder.Property(entity => entity.FechaInicioSuscripcion).HasConversion<UtcDateTimeConverter>();
        builder.Property(entity => entity.FechaCreacion).HasConversion<UtcDateTimeConverter>();
        builder.Property(entity => entity.FechaActualizacion).HasConversion<NullableUtcDateTimeConverter>();
    }
}

public sealed class RolUtcTimestampConfiguration : IEntityTypeConfiguration<Rol>
{
    public void Configure(EntityTypeBuilder<Rol> builder)
    {
        builder.Property(entity => entity.FechaCreacion).HasConversion<UtcDateTimeConverter>();
        builder.Property(entity => entity.FechaActualizacion).HasConversion<NullableUtcDateTimeConverter>();
    }
}

public sealed class UsuarioUtcTimestampConfiguration : IEntityTypeConfiguration<Usuario>
{
    public void Configure(EntityTypeBuilder<Usuario> builder)
    {
        builder.Property(entity => entity.UltimoAcceso).HasConversion<NullableUtcDateTimeConverter>();
        builder.Property(entity => entity.FechaCreacion).HasConversion<UtcDateTimeConverter>();
        builder.Property(entity => entity.FechaActualizacion).HasConversion<NullableUtcDateTimeConverter>();
    }
}

public sealed class AgendaUtcTimestampConfiguration : IEntityTypeConfiguration<Agenda>
{
    public void Configure(EntityTypeBuilder<Agenda> builder)
    {
        builder.Property(entity => entity.NotaGeneralActualizadaEn).HasConversion<NullableUtcDateTimeConverter>();
        builder.Property(entity => entity.FechaCreacion).HasConversion<UtcDateTimeConverter>();
        builder.Property(entity => entity.FechaActualizacion).HasConversion<NullableUtcDateTimeConverter>();
    }
}

public sealed class UsuarioAgendaUtcTimestampConfiguration : IEntityTypeConfiguration<UsuarioAgenda>
{
    public void Configure(EntityTypeBuilder<UsuarioAgenda> builder) =>
        builder.Property(entity => entity.FechaAsignacion).HasConversion<UtcDateTimeConverter>();
}

public sealed class RefreshTokenUtcTimestampConfiguration : IEntityTypeConfiguration<RefreshToken>
{
    public void Configure(EntityTypeBuilder<RefreshToken> builder)
    {
        builder.Property(entity => entity.ExpiraEn).HasConversion<UtcDateTimeConverter>();
        builder.Property(entity => entity.CreadoEn).HasConversion<UtcDateTimeConverter>();
        builder.Property(entity => entity.RevocadoEn).HasConversion<NullableUtcDateTimeConverter>();
    }
}

public sealed class ConfiguracionPropietarioUtcTimestampConfiguration : IEntityTypeConfiguration<ConfiguracionPropietario>
{
    public void Configure(EntityTypeBuilder<ConfiguracionPropietario> builder) =>
        builder.Property(entity => entity.FechaActualizacion).HasConversion<UtcDateTimeConverter>();
}

public sealed class EtiquetaClienteUtcTimestampConfiguration : IEntityTypeConfiguration<EtiquetaCliente>
{
    public void Configure(EntityTypeBuilder<EtiquetaCliente> builder) =>
        builder.Property(entity => entity.FechaCreacion).HasConversion<UtcDateTimeConverter>();
}

public sealed class ClienteUtcTimestampConfiguration : IEntityTypeConfiguration<Cliente>
{
    public void Configure(EntityTypeBuilder<Cliente> builder)
    {
        builder.Property(entity => entity.FechaCreacion).HasConversion<UtcDateTimeConverter>();
        builder.Property(entity => entity.FechaActualizacion).HasConversion<NullableUtcDateTimeConverter>();
    }
}

public sealed class EventoUtcTimestampConfiguration : IEntityTypeConfiguration<Evento>
{
    public void Configure(EntityTypeBuilder<Evento> builder)
    {
        builder.Property(e => e.FechaInicioUtc).HasConversion<UtcDateTimeConverter>();
        builder.Property(e => e.FechaFinUtc).HasConversion<UtcDateTimeConverter>();
        builder.Property(e => e.DecoracionInicioUtc).HasConversion<NullableUtcDateTimeConverter>();
        builder.Property(e => e.OcupacionInicioUtc).HasConversion<UtcDateTimeConverter>();
        builder.Property(e => e.OcupacionFinUtc).HasConversion<UtcDateTimeConverter>();
        builder.Property(e => e.CanceladoEnUtc).HasConversion<NullableUtcDateTimeConverter>();
        builder.Property(e => e.FechaCreacion).HasConversion<UtcDateTimeConverter>();
        builder.Property(e => e.FechaActualizacion).HasConversion<NullableUtcDateTimeConverter>();
    }
}

public sealed class MovimientoUtcTimestampConfiguration : IEntityTypeConfiguration<Movimiento>
{
    public void Configure(EntityTypeBuilder<Movimiento> builder)
    {
        builder.Property(e => e.FechaPagoUtc).HasConversion<UtcDateTimeConverter>();
        builder.Property(e => e.FechaRegistroUtc).HasConversion<UtcDateTimeConverter>();
        builder.Property(e => e.AnuladoEnUtc).HasConversion<NullableUtcDateTimeConverter>();
    }
}
