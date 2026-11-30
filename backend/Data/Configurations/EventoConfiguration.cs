using Alafe.Api.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Alafe.Api.Data.Configurations;

public sealed class EventoConfiguration : IEntityTypeConfiguration<Evento>
{
    public void Configure(EntityTypeBuilder<Evento> b)
    {
        b.ToTable("Eventos", t =>
        {
            t.HasCheckConstraint("CK_Eventos_Estado", "Estado IN (N'Pendiente',N'Confirmado',N'Cancelado')");
            t.HasCheckConstraint("CK_Eventos_Intervalo", "FinLocal>InicioLocal AND FechaFinUtc>FechaInicioUtc");
            t.HasCheckConstraint("CK_Eventos_HorasExtra_Enteras", "HorasExtra >= 0 AND HorasExtra = FLOOR(HorasExtra)");
            t.HasCheckConstraint("CK_Eventos_FinEfectivo", "(HorasExtra = 0 AND FinEfectivoLocal = FinLocal AND OcupacionFinUtc = FechaFinUtc) OR (HorasExtra > 0 AND FinEfectivoLocal > FinLocal AND OcupacionFinUtc > FechaFinUtc)");
            t.HasCheckConstraint("CK_Eventos_Decoracion", "(TieneDecoracion=0 AND DecoracionInicioLocal IS NULL AND DecoracionInicioUtc IS NULL AND OcupacionInicioUtc=FechaInicioUtc) OR (TieneDecoracion=1 AND DecoracionInicioLocal IS NOT NULL AND DecoracionInicioUtc IS NOT NULL AND DecoracionInicioLocal<InicioLocal AND DecoracionInicioUtc<FechaInicioUtc AND OcupacionInicioUtc=DecoracionInicioUtc)");
            t.HasCheckConstraint("CK_Eventos_Finanzas", "CostoBase>=0 AND HorasExtra>=0 AND CostoHoraExtra>=0 AND MontoTotal>=0 AND AnticipoMonto>=0 AND MontoPagado>=0 AND MontoPagado<=MontoTotal AND (AnticipoTipoCambio IS NULL OR AnticipoTipoCambio>0)");
        });
        b.HasKey(x => x.Id).HasName("PK_Eventos");
        b.Property(x => x.Titulo).HasMaxLength(200).IsRequired();
        b.Property(x => x.Estado).HasMaxLength(20).HasDefaultValue(Evento.Pendiente).IsRequired();
        b.Property(x => x.EsEventoEspecial).HasDefaultValue(false);
        b.Property(x => x.ZonaHorariaIana).HasMaxLength(64).IsRequired();
        foreach (var p in new[] { nameof(Evento.InicioLocal), nameof(Evento.FinLocal), nameof(Evento.FinEfectivoLocal), nameof(Evento.FechaInicioUtc), nameof(Evento.FechaFinUtc), nameof(Evento.OcupacionInicioUtc), nameof(Evento.OcupacionFinUtc), nameof(Evento.FechaCreacion) })
            b.Property<DateTime>(p).HasColumnType("datetime2(0)");
        foreach (var p in new[] { nameof(Evento.DecoracionInicioLocal), nameof(Evento.DecoracionInicioUtc), nameof(Evento.CanceladoEnUtc), nameof(Evento.FechaActualizacion) })
            b.Property<DateTime?>(p).HasColumnType("datetime2(0)");
        b.Property(x => x.TieneDecoracion).HasDefaultValue(false);
        b.Property(x => x.MonedaCodigo).HasColumnType("char(3)").HasMaxLength(3).IsFixedLength().IsUnicode(false).IsRequired();
        b.Property(x => x.AnticipoMonedaCodigo).HasColumnType("char(3)").HasMaxLength(3).IsFixedLength().IsUnicode(false);
        b.Property(x => x.CostoBase).HasPrecision(12, 2).HasDefaultValue(0m);
        b.Property(x => x.HorasExtra).HasPrecision(5, 2).HasDefaultValue(0m);
        b.Property(x => x.CostoHoraExtra).HasPrecision(12, 2).HasDefaultValue(0m);
        b.Property(x => x.MontoTotal).HasPrecision(12, 2).HasDefaultValue(0m);
        b.Property(x => x.AnticipoMonto).HasPrecision(12, 2).HasDefaultValue(0m);
        b.Property(x => x.AnticipoTipoCambio).HasPrecision(10, 4);
        b.Property(x => x.MontoPagado).HasPrecision(12, 2).HasDefaultValue(0m);
        b.Property(x => x.Notas).HasMaxLength(1000);
        b.Property(x => x.MotivoCancelacion).HasMaxLength(300);
        b.Property(x => x.RowVersion).IsRowVersion();
        b.HasIndex(x => new { x.AgendaId, x.OcupacionInicioUtc }).IncludeProperties(x => new { x.FechaFinUtc, x.OcupacionFinUtc, x.Estado, x.PropietarioId }).HasDatabaseName("IX_Eventos_Agenda_Ocupacion");
        b.HasIndex(x => new { x.PropietarioId, x.ClienteId, x.FechaInicioUtc }).IsDescending(false, false, true).IncludeProperties(x => new { x.AgendaId, x.Titulo, x.InicioLocal, x.FinLocal, x.FechaFinUtc, x.Estado, x.MontoTotal, x.MontoPagado, x.MonedaCodigo }).HasDatabaseName("IX_Eventos_Propietario_Cliente");
        b.HasOne(x => x.Agenda).WithMany().HasForeignKey(x => new { x.PropietarioId, x.AgendaId }).HasPrincipalKey(x => new { x.PropietarioId, x.Id }).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_Eventos_Agendas_Tenant");
        b.HasOne(x => x.Cliente).WithMany().HasForeignKey(x => new { x.PropietarioId, x.ClienteId }).HasPrincipalKey(x => new { x.PropietarioId, x.Id }).IsRequired(false).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_Eventos_Clientes_Tenant");
        b.HasOne<Propietario>().WithMany().HasForeignKey(x => x.PropietarioId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_Eventos_Propietarios");
        b.HasOne(x => x.Moneda).WithMany().HasForeignKey(x => x.MonedaCodigo).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_Eventos_Monedas");
        b.HasOne(x => x.AnticipoMoneda).WithMany().HasForeignKey(x => x.AnticipoMonedaCodigo).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_Eventos_AnticipoMonedas");
        b.HasOne<Usuario>().WithMany().HasForeignKey(x => x.CreadoPorUsuarioId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_Eventos_CreadoPor");
        b.HasOne<Usuario>().WithMany().HasForeignKey(x => x.ActualizadoPorUsuarioId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_Eventos_ActualizadoPor");
        b.HasOne<Usuario>().WithMany().HasForeignKey(x => x.CanceladoPorUsuarioId).OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_Eventos_CanceladoPor");
    }
}
