-- Lote 1: agregar las columnas como nullable para permitir backfill.
IF COL_LENGTH(N'dbo.Eventos', N'FinEfectivoLocal') IS NULL
BEGIN
    ALTER TABLE dbo.Eventos ADD FinEfectivoLocal DATETIME2(0) NULL;
END;
IF COL_LENGTH(N'dbo.Eventos', N'OcupacionFinUtc') IS NULL
BEGIN
    ALTER TABLE dbo.Eventos ADD OcupacionFinUtc DATETIME2(0) NULL;
END;
GO

-- Lote 2: backfill con horas enteras truncadas hacia abajo para datos legados.
UPDATE dbo.Eventos
SET FinEfectivoLocal = DATEADD(HOUR, CAST(FLOOR(HorasExtra) AS INT), FinLocal)
WHERE FinEfectivoLocal IS NULL;
UPDATE dbo.Eventos
SET OcupacionFinUtc = DATEADD(HOUR, CAST(FLOOR(HorasExtra) AS INT), FechaFinUtc)
WHERE OcupacionFinUtc IS NULL;
GO

-- Lote 3: endurecer columnas solo si todavía permiten NULL.
IF COLUMNPROPERTY(OBJECT_ID(N'dbo.Eventos'), N'FinEfectivoLocal', 'AllowsNull') = 1
BEGIN
    ALTER TABLE dbo.Eventos ALTER COLUMN FinEfectivoLocal DATETIME2(0) NOT NULL;
END;
IF COLUMNPROPERTY(OBJECT_ID(N'dbo.Eventos'), N'OcupacionFinUtc', 'AllowsNull') = 1
BEGIN
    ALTER TABLE dbo.Eventos ALTER COLUMN OcupacionFinUtc DATETIME2(0) NOT NULL;
END;
GO

-- Lote 4: restricciones de horas enteras e intervalo efectivo.
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE parent_object_id = OBJECT_ID(N'dbo.Eventos') AND name = N'CK_Eventos_HorasExtra_Enteras')
BEGIN
    ALTER TABLE dbo.Eventos ADD CONSTRAINT CK_Eventos_HorasExtra_Enteras
        CHECK (HorasExtra >= 0 AND HorasExtra = FLOOR(HorasExtra));
END;
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE parent_object_id = OBJECT_ID(N'dbo.Eventos') AND name = N'CK_Eventos_FinEfectivo')
BEGIN
    ALTER TABLE dbo.Eventos ADD CONSTRAINT CK_Eventos_FinEfectivo CHECK (
        (HorasExtra = 0 AND FinEfectivoLocal = FinLocal AND OcupacionFinUtc = FechaFinUtc) OR
        (HorasExtra > 0 AND FinEfectivoLocal > FinLocal AND OcupacionFinUtc > FechaFinUtc));
END;
GO

-- Lote 5: actualizar el índice conservando su nombre e idempotencia.
IF EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.Eventos') AND name = N'IX_Eventos_Agenda_Ocupacion')
BEGIN
    CREATE NONCLUSTERED INDEX IX_Eventos_Agenda_Ocupacion ON dbo.Eventos(AgendaId, OcupacionInicioUtc)
        INCLUDE (FechaFinUtc, OcupacionFinUtc, Estado, PropietarioId) WITH (DROP_EXISTING = ON);
END
ELSE
BEGIN
    CREATE NONCLUSTERED INDEX IX_Eventos_Agenda_Ocupacion ON dbo.Eventos(AgendaId, OcupacionInicioUtc)
        INCLUDE (FechaFinUtc, OcupacionFinUtc, Estado, PropietarioId);
END;
GO
