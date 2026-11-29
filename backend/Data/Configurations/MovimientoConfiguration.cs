using Alafe.Api.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Alafe.Api.Data.Configurations;

public sealed class MovimientoConfiguration : IEntityTypeConfiguration<Movimiento>
{
    public void Configure(EntityTypeBuilder<Movimiento> b)
    {
        b.ToTable("Movimientos", t =>
        {
            t.HasCheckConstraint("CK_Movimientos_Tipo", "Tipo IN (N'Pago', N'Devolucion')");
            t.HasCheckConstraint("CK_Movimientos_Concepto", "Concepto IN (N'Anticipo', N'Abono', N'Liquidacion', N'HorasExtra', N'Devolucion')");
            t.HasCheckConstraint("CK_Movimientos_TipoConcepto", "(Tipo = N'Devolucion' AND Concepto = N'Devolucion') OR (Tipo = N'Pago' AND Concepto <> N'Devolucion')");
            t.HasCheckConstraint("CK_Movimientos_MetodoPago", "MetodoPago IN (N'Efectivo', N'Transferencia')");
            t.HasCheckConstraint("CK_Movimientos_Montos", "MontoOriginal > 0 AND TipoCambio > 0 AND MontoEquivalente > 0");
            t.HasCheckConstraint("CK_Movimientos_Anulacion", "(Anulado = 0 AND AnuladoEnUtc IS NULL AND AnuladoPorUsuarioId IS NULL AND MotivoAnulacion IS NULL) OR (Anulado = 1 AND AnuladoEnUtc IS NOT NULL AND AnuladoPorUsuarioId IS NOT NULL AND MotivoAnulacion IS NOT NULL)");
        });

        b.HasKey(x => x.Id).HasName("PK_Movimientos");
        b.Property(x => x.Tipo).HasMaxLength(15).IsRequired();
        b.Property(x => x.Concepto).HasMaxLength(20).IsRequired();
        b.Property(x => x.MetodoPago).HasMaxLength(20).IsRequired();
        b.Property(x => x.MonedaCodigo).HasColumnType("char(3)").HasMaxLength(3).IsFixedLength().IsUnicode(false).IsRequired();
        b.Property(x => x.MontoOriginal).HasPrecision(12, 2);
        b.Property(x => x.TipoCambio).HasPrecision(10, 4).HasDefaultValue(1.0000m);
        b.Property(x => x.MontoEquivalente).HasPrecision(12, 2);
        b.Property(x => x.Referencia).HasMaxLength(100);
        b.Property(x => x.Notas).HasMaxLength(300);
        b.Property(x => x.MotivoAnulacion).HasMaxLength(300);
        b.Property(x => x.FechaPagoLocal).HasColumnType("datetime2(0)");
        b.Property(x => x.FechaPagoUtc).HasColumnType("datetime2(0)");
        b.Property(x => x.FechaRegistroUtc).HasColumnType("datetime2(0)").HasDefaultValueSql("SYSUTCDATETIME()");
        b.Property(x => x.AnuladoEnUtc).HasColumnType("datetime2(0)");
        b.Property(x => x.Anulado).HasDefaultValue(false);
        b.Property(x => x.RowVersion).IsRowVersion();

        b.HasIndex(x => new { x.PropietarioId, x.EventoId, x.Anulado, x.FechaPagoUtc })
            .IsDescending(false, false, false, true)
            .HasDatabaseName("IX_Movimientos_Propietario_Evento");
        b.HasIndex(x => new { x.PropietarioId, x.AgendaId, x.FechaPagoUtc })
            .IsDescending(false, false, true)
            .IncludeProperties(x => new { x.Tipo, x.MetodoPago, x.MontoEquivalente, x.Anulado })
            .HasDatabaseName("IX_Movimientos_Propietario_Agenda_FechaPago");

        b.HasOne(x => x.Propietario).WithMany().HasForeignKey(x => x.PropietarioId)
            .OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_Movimientos_Propietarios");
        b.HasOne(x => x.Agenda).WithMany().HasForeignKey(x => new { x.PropietarioId, x.AgendaId })
            .HasPrincipalKey(x => new { x.PropietarioId, x.Id })
            .OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_Movimientos_Agendas_Tenant");
        b.HasOne(x => x.Evento).WithMany().HasForeignKey(x => new { x.PropietarioId, x.EventoId })
            .HasPrincipalKey(x => new { x.PropietarioId, x.Id })
            .OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_Movimientos_Eventos_Tenant");
        b.HasOne(x => x.Moneda).WithMany().HasForeignKey(x => x.MonedaCodigo)
            .OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_Movimientos_Monedas");
        b.HasOne(x => x.RegistradoPorUsuario).WithMany().HasForeignKey(x => x.RegistradoPorUsuarioId)
            .OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_Movimientos_RegistradoPor");
        b.HasOne(x => x.AnuladoPorUsuario).WithMany().HasForeignKey(x => x.AnuladoPorUsuarioId)
            .OnDelete(DeleteBehavior.NoAction).HasConstraintName("FK_Movimientos_AnuladoPor");
    }
}
