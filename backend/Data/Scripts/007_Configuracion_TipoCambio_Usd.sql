/* ==========================================================================================
   SCRIPT: 007_Configuracion_TipoCambio_Usd.sql
   Agrega la cotización global de referencia USD/MXN, idempotente para bases existentes.
   ========================================================================================== */

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

IF COL_LENGTH(N'dbo.ConfiguracionPropietario', N'TipoCambioUsdMxn') IS NULL
BEGIN
    ALTER TABLE dbo.ConfiguracionPropietario
        ADD TipoCambioUsdMxn DECIMAL(10,4) NOT NULL
            CONSTRAINT DF_ConfProp_TipoCambioUsdMxn DEFAULT (18.0000);
END;
GO

IF NOT EXISTS
(
    SELECT 1
    FROM sys.default_constraints
    WHERE name = N'DF_ConfProp_TipoCambioUsdMxn'
      AND parent_object_id = OBJECT_ID(N'dbo.ConfiguracionPropietario')
)
BEGIN
    ALTER TABLE dbo.ConfiguracionPropietario
        ADD CONSTRAINT DF_ConfProp_TipoCambioUsdMxn
            DEFAULT (18.0000) FOR TipoCambioUsdMxn;
END;
GO

/* Repara valores inválidos solo si la columna ya existía sin la restricción. */
UPDATE dbo.ConfiguracionPropietario
SET TipoCambioUsdMxn = 18.0000
WHERE TipoCambioUsdMxn <= 0;
GO

IF NOT EXISTS
(
    SELECT 1
    FROM sys.check_constraints
    WHERE name = N'CK_ConfProp_TipoCambioUsdMxn'
      AND parent_object_id = OBJECT_ID(N'dbo.ConfiguracionPropietario')
)
BEGIN
    ALTER TABLE dbo.ConfiguracionPropietario WITH CHECK
        ADD CONSTRAINT CK_ConfProp_TipoCambioUsdMxn
            CHECK (TipoCambioUsdMxn > 0);
END;
GO
