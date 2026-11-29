/* Libro mayor de pagos y devoluciones. Script manual, idempotente y compatible con DBeaver. */

-- Lote 1: llave alterna requerida por la FK compuesta de tenant.
IF OBJECT_ID(N'dbo.UQ_Eventos_Propietario_Id', N'UQ') IS NULL
AND NOT EXISTS (
    SELECT 1
    FROM sys.key_constraints kc
    JOIN sys.index_columns ic1 ON ic1.object_id = kc.parent_object_id AND ic1.index_id = kc.unique_index_id AND ic1.key_ordinal = 1
    JOIN sys.columns c1 ON c1.object_id = ic1.object_id AND c1.column_id = ic1.column_id
    JOIN sys.index_columns ic2 ON ic2.object_id = kc.parent_object_id AND ic2.index_id = kc.unique_index_id AND ic2.key_ordinal = 2
    JOIN sys.columns c2 ON c2.object_id = ic2.object_id AND c2.column_id = ic2.column_id
    WHERE kc.parent_object_id = OBJECT_ID(N'dbo.Eventos')
      AND kc.type = N'UQ'
      AND c1.name = N'PropietarioId'
      AND c2.name = N'Id'
      AND (SELECT COUNT(*) FROM sys.index_columns ic
           WHERE ic.object_id = kc.parent_object_id AND ic.index_id = kc.unique_index_id AND ic.key_ordinal > 0) = 2
)
BEGIN
    ALTER TABLE dbo.Eventos ADD CONSTRAINT UQ_Eventos_Propietario_Id UNIQUE (PropietarioId, Id);
END;
GO

-- Lote 2: crear el libro mayor.
IF OBJECT_ID(N'dbo.Movimientos', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Movimientos (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Movimientos PRIMARY KEY,
        PropietarioId INT NOT NULL,
        AgendaId INT NOT NULL,
        EventoId INT NOT NULL,
        Tipo NVARCHAR(15) NOT NULL,
        Concepto NVARCHAR(20) NOT NULL,
        MetodoPago NVARCHAR(20) NOT NULL,
        MonedaCodigo CHAR(3) NOT NULL,
        MontoOriginal DECIMAL(12,2) NOT NULL,
        TipoCambio DECIMAL(10,4) NOT NULL CONSTRAINT DF_Movimientos_TipoCambio DEFAULT (1.0000),
        MontoEquivalente DECIMAL(12,2) NOT NULL,
        Referencia NVARCHAR(100) NULL,
        Notas NVARCHAR(300) NULL,
        FechaPagoLocal DATETIME2(0) NOT NULL,
        FechaPagoUtc DATETIME2(0) NOT NULL,
        FechaRegistroUtc DATETIME2(0) NOT NULL CONSTRAINT DF_Movimientos_FechaRegistroUtc DEFAULT (SYSUTCDATETIME()),
        RegistradoPorUsuarioId INT NOT NULL,
        Anulado BIT NOT NULL CONSTRAINT DF_Movimientos_Anulado DEFAULT (0),
        AnuladoEnUtc DATETIME2(0) NULL,
        AnuladoPorUsuarioId INT NULL,
        MotivoAnulacion NVARCHAR(300) NULL,
        RowVersion ROWVERSION NOT NULL,
        CONSTRAINT CK_Movimientos_Tipo CHECK (Tipo IN (N'Pago', N'Devolucion')),
        CONSTRAINT CK_Movimientos_Concepto CHECK (Concepto IN (N'Anticipo', N'Abono', N'Liquidacion', N'HorasExtra', N'Devolucion')),
        CONSTRAINT CK_Movimientos_TipoConcepto CHECK ((Tipo = N'Devolucion' AND Concepto = N'Devolucion') OR (Tipo = N'Pago' AND Concepto <> N'Devolucion')),
        CONSTRAINT CK_Movimientos_MetodoPago CHECK (MetodoPago IN (N'Efectivo', N'Transferencia')),
        CONSTRAINT CK_Movimientos_Montos CHECK (MontoOriginal > 0 AND TipoCambio > 0 AND MontoEquivalente > 0),
        CONSTRAINT CK_Movimientos_Anulacion CHECK (
            (Anulado = 0 AND AnuladoEnUtc IS NULL AND AnuladoPorUsuarioId IS NULL AND MotivoAnulacion IS NULL) OR
            (Anulado = 1 AND AnuladoEnUtc IS NOT NULL AND AnuladoPorUsuarioId IS NOT NULL AND MotivoAnulacion IS NOT NULL)),
        CONSTRAINT FK_Movimientos_Propietarios FOREIGN KEY (PropietarioId) REFERENCES dbo.Propietarios(Id) ON DELETE NO ACTION,
        CONSTRAINT FK_Movimientos_Agendas_Tenant FOREIGN KEY (PropietarioId, AgendaId) REFERENCES dbo.Agendas(PropietarioId, Id) ON DELETE NO ACTION,
        CONSTRAINT FK_Movimientos_Eventos_Tenant FOREIGN KEY (PropietarioId, EventoId) REFERENCES dbo.Eventos(PropietarioId, Id) ON DELETE NO ACTION,
        CONSTRAINT FK_Movimientos_Monedas FOREIGN KEY (MonedaCodigo) REFERENCES dbo.Monedas(Codigo) ON DELETE NO ACTION,
        CONSTRAINT FK_Movimientos_RegistradoPor FOREIGN KEY (RegistradoPorUsuarioId) REFERENCES dbo.Usuarios(Id) ON DELETE NO ACTION,
        CONSTRAINT FK_Movimientos_AnuladoPor FOREIGN KEY (AnuladoPorUsuarioId) REFERENCES dbo.Usuarios(Id) ON DELETE NO ACTION
    );
END;
GO

-- Lote 3: índices de consulta e historial.
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.Movimientos') AND name = N'IX_Movimientos_Propietario_Evento')
BEGIN
    CREATE NONCLUSTERED INDEX IX_Movimientos_Propietario_Evento
        ON dbo.Movimientos (PropietarioId, EventoId, Anulado, FechaPagoUtc DESC);
END;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.Movimientos') AND name = N'IX_Movimientos_Propietario_Agenda_FechaPago')
BEGIN
    CREATE NONCLUSTERED INDEX IX_Movimientos_Propietario_Agenda_FechaPago
        ON dbo.Movimientos (PropietarioId, AgendaId, FechaPagoUtc DESC)
        INCLUDE (Tipo, MetodoPago, MontoEquivalente, Anulado);
END;
GO

-- Lote 4: migrar el anticipo legado solo cuando no exista historial del evento.
INSERT INTO dbo.Movimientos (
    PropietarioId, AgendaId, EventoId, Tipo, Concepto, MetodoPago, MonedaCodigo,
    MontoOriginal, TipoCambio, MontoEquivalente, FechaPagoLocal, FechaPagoUtc,
    FechaRegistroUtc, RegistradoPorUsuarioId, Notas)
SELECT
    e.PropietarioId,
    e.AgendaId,
    e.Id,
    N'Pago',
    N'Anticipo',
    N'Efectivo',
    CASE WHEN e.AnticipoMonto > 0 AND e.AnticipoMonedaCodigo IS NOT NULL
              AND ROUND(e.AnticipoMonto * COALESCE(e.AnticipoTipoCambio, 1.0000), 2) = e.MontoPagado
         THEN e.AnticipoMonedaCodigo ELSE e.MonedaCodigo END,
    CASE WHEN e.AnticipoMonto > 0 AND e.AnticipoMonedaCodigo IS NOT NULL
              AND ROUND(e.AnticipoMonto * COALESCE(e.AnticipoTipoCambio, 1.0000), 2) = e.MontoPagado
         THEN e.AnticipoMonto ELSE e.MontoPagado END,
    CASE WHEN e.AnticipoMonto > 0 AND e.AnticipoMonedaCodigo IS NOT NULL
              AND ROUND(e.AnticipoMonto * COALESCE(e.AnticipoTipoCambio, 1.0000), 2) = e.MontoPagado
         THEN COALESCE(e.AnticipoTipoCambio, 1.0000) ELSE 1.0000 END,
    e.MontoPagado,
    CAST(CASE e.ZonaHorariaIana
        WHEN N'America/Matamoros' THEN e.FechaCreacion AT TIME ZONE N'UTC' AT TIME ZONE N'Central Standard Time'
        WHEN N'America/Monterrey' THEN e.FechaCreacion AT TIME ZONE N'UTC' AT TIME ZONE N'Central Standard Time (Mexico)'
        WHEN N'America/Mexico_City' THEN e.FechaCreacion AT TIME ZONE N'UTC' AT TIME ZONE N'Central Standard Time (Mexico)'
        WHEN N'America/Chihuahua' THEN e.FechaCreacion AT TIME ZONE N'UTC' AT TIME ZONE N'Mountain Standard Time (Mexico)'
        WHEN N'America/Tijuana' THEN e.FechaCreacion AT TIME ZONE N'UTC' AT TIME ZONE N'Pacific Standard Time'
        ELSE DATEADD(MINUTE, DATEDIFF(MINUTE, e.FechaInicioUtc, e.InicioLocal), e.FechaCreacion) END AS DATETIME2(0)),
    e.FechaCreacion,
    e.FechaCreacion,
    e.CreadoPorUsuarioId,
    N'Anticipo inicial migrado automáticamente'
FROM dbo.Eventos e
WHERE e.MontoPagado > 0
  AND NOT EXISTS (
      SELECT 1
      FROM dbo.Movimientos m
      WHERE m.PropietarioId = e.PropietarioId
        AND m.EventoId = e.Id
  );
GO
