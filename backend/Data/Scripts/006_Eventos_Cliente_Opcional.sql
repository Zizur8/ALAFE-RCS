/* Permite eventos sin cliente y conserva la FK tenant cuando ClienteId tiene valor. */
IF OBJECT_ID(N'dbo.Eventos', N'U') IS NULL
    THROW 50001, 'No existe dbo.Eventos; ejecute primero los scripts base.', 1;
GO

IF COL_LENGTH(N'dbo.Eventos', N'ClienteId') IS NULL
    THROW 50002, 'No existe dbo.Eventos.ClienteId.', 1;
GO

IF COLUMNPROPERTY(OBJECT_ID(N'dbo.Eventos'), N'ClienteId', 'AllowsNull') = 0
BEGIN
    IF EXISTS (
        SELECT 1 FROM sys.indexes
        WHERE object_id = OBJECT_ID(N'dbo.Eventos')
          AND name = N'IX_Eventos_Propietario_Cliente'
    )
        DROP INDEX IX_Eventos_Propietario_Cliente ON dbo.Eventos;

    IF EXISTS (
        SELECT 1 FROM sys.foreign_keys
        WHERE parent_object_id = OBJECT_ID(N'dbo.Eventos')
          AND name = N'FK_Eventos_Clientes_Tenant'
    )
        ALTER TABLE dbo.Eventos DROP CONSTRAINT FK_Eventos_Clientes_Tenant;

    ALTER TABLE dbo.Eventos ALTER COLUMN ClienteId INT NULL;
END;
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.foreign_keys
    WHERE parent_object_id = OBJECT_ID(N'dbo.Eventos')
      AND name = N'FK_Eventos_Clientes_Tenant'
)
BEGIN
    ALTER TABLE dbo.Eventos WITH CHECK
        ADD CONSTRAINT FK_Eventos_Clientes_Tenant
        FOREIGN KEY (PropietarioId, ClienteId)
        REFERENCES dbo.Clientes (PropietarioId, Id)
        ON DELETE NO ACTION;
END;
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'dbo.Eventos')
      AND name = N'IX_Eventos_Propietario_Cliente'
)
BEGIN
    CREATE NONCLUSTERED INDEX IX_Eventos_Propietario_Cliente
        ON dbo.Eventos (PropietarioId, ClienteId, FechaInicioUtc DESC)
        INCLUDE (AgendaId, Titulo, InicioLocal, FinLocal, FechaFinUtc, Estado,
                 MontoTotal, MontoPagado, MonedaCodigo);
END;
GO
