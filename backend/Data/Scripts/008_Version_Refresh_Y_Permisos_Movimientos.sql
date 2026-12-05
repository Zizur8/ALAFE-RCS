SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    IF COL_LENGTH(N'dbo.RefreshTokens', N'TokenVersion') IS NULL
        ALTER TABLE dbo.RefreshTokens ADD TokenVersion INT NULL;

    -- The separate compilation can see the column on first execution.
    EXEC sys.sp_executesql N'
        UPDATE dbo.RefreshTokens
        SET TokenVersion = 0, RevocadoEn = COALESCE(RevocadoEn, SYSUTCDATETIME())
        WHERE TokenVersion IS NULL OR TokenVersion < 0 OR (TokenVersion = 0 AND RevocadoEn IS NULL);';

    IF COLUMNPROPERTY(OBJECT_ID(N'dbo.RefreshTokens'), N'TokenVersion', 'AllowsNull') = 1
        EXEC sys.sp_executesql N'ALTER TABLE dbo.RefreshTokens ALTER COLUMN TokenVersion INT NOT NULL;';

    IF NOT EXISTS (
        SELECT 1 FROM sys.check_constraints
        WHERE parent_object_id = OBJECT_ID(N'dbo.RefreshTokens') AND name = N'CK_RefreshTokens_TokenVersion'
    )
        EXEC sys.sp_executesql N'
            ALTER TABLE dbo.RefreshTokens WITH CHECK ADD CONSTRAINT CK_RefreshTokens_TokenVersion
            CHECK (TokenVersion > 0 OR (TokenVersion = 0 AND RevocadoEn IS NOT NULL));';

    DECLARE @Permisos TABLE (
        Clave NVARCHAR(100) PRIMARY KEY,
        Descripcion NVARCHAR(250) NOT NULL,
        EsParaRecepcionista BIT NOT NULL
    );
    INSERT INTO @Permisos (Clave, Descripcion, EsParaRecepcionista) VALUES
        (N'movimientos.consultar',    N'Consultar pagos, devoluciones y saldos de eventos.', 1),
        (N'movimientos.registrar',    N'Registrar pagos, abonos y anticipos.', 1),
        (N'movimientos.devoluciones', N'Registrar devoluciones.', 0),
        (N'movimientos.anular',       N'Anular movimientos registrados.', 0);

    INSERT INTO dbo.Permisos (Clave, Modulo, Descripcion)
    SELECT p.Clave, N'Movimientos', p.Descripcion
    FROM @Permisos AS p
    WHERE NOT EXISTS (SELECT 1 FROM dbo.Permisos AS actual WITH (UPDLOCK, HOLDLOCK) WHERE actual.Clave = p.Clave);

    INSERT INTO dbo.RolPermisos (RolId, PermisoId)
    SELECT r.Id, p.Id
    FROM dbo.Roles AS r
    CROSS JOIN @Permisos AS nuevo
    INNER JOIN dbo.Permisos AS p ON p.Clave = nuevo.Clave
    WHERE r.EsSistema = 1
      AND (r.Nombre = N'Administrador' OR (r.Nombre = N'Recepcionista' AND nuevo.EsParaRecepcionista = 1))
      AND NOT EXISTS (
          SELECT 1 FROM dbo.RolPermisos AS actual WITH (UPDLOCK, HOLDLOCK)
          WHERE actual.RolId = r.Id AND actual.PermisoId = p.Id
      );

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
