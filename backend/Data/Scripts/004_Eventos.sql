/* Persistencia de eventos. Script manual e idempotente. Todas las FKs usan NO ACTION. */
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.Agendas') AND name=N'UQ_Agendas_Propietario_Id')
    CREATE UNIQUE INDEX UQ_Agendas_Propietario_Id ON dbo.Agendas(PropietarioId, Id);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.Clientes') AND name=N'UQ_Clientes_Propietario_Id')
    CREATE UNIQUE INDEX UQ_Clientes_Propietario_Id ON dbo.Clientes(PropietarioId, Id);
GO
IF OBJECT_ID(N'dbo.Eventos',N'U') IS NULL
BEGIN
 CREATE TABLE dbo.Eventos(
  Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Eventos PRIMARY KEY,
  PropietarioId INT NOT NULL, AgendaId INT NOT NULL, ClienteId INT NOT NULL,
  Titulo NVARCHAR(200) NOT NULL,
  Estado NVARCHAR(20) NOT NULL CONSTRAINT DF_Eventos_Estado DEFAULT(N'Pendiente'),
  EsEventoEspecial BIT NOT NULL CONSTRAINT DF_Eventos_Especial DEFAULT(0),
  ZonaHorariaIana NVARCHAR(64) NOT NULL,
  InicioLocal DATETIME2(0) NOT NULL, FinLocal DATETIME2(0) NOT NULL,
  FechaInicioUtc DATETIME2(0) NOT NULL, FechaFinUtc DATETIME2(0) NOT NULL,
  TieneDecoracion BIT NOT NULL CONSTRAINT DF_Eventos_TieneDecoracion DEFAULT(0),
  DecoracionInicioLocal DATETIME2(0) NULL, DecoracionInicioUtc DATETIME2(0) NULL,
  OcupacionInicioUtc DATETIME2(0) NOT NULL,
  MonedaCodigo CHAR(3) NOT NULL,
  CostoBase DECIMAL(12,2) NOT NULL CONSTRAINT DF_Eventos_CostoBase DEFAULT(0),
  HorasExtra DECIMAL(5,2) NOT NULL CONSTRAINT DF_Eventos_HorasExtra DEFAULT(0),
  CostoHoraExtra DECIMAL(12,2) NOT NULL CONSTRAINT DF_Eventos_CostoHoraExtra DEFAULT(0),
  MontoTotal DECIMAL(12,2) NOT NULL CONSTRAINT DF_Eventos_MontoTotal DEFAULT(0),
  AnticipoMonto DECIMAL(12,2) NOT NULL CONSTRAINT DF_Eventos_AnticipoMonto DEFAULT(0),
  AnticipoMonedaCodigo CHAR(3) NULL, AnticipoTipoCambio DECIMAL(10,4) NULL,
  MontoPagado DECIMAL(12,2) NOT NULL CONSTRAINT DF_Eventos_MontoPagado DEFAULT(0),
  Notas NVARCHAR(1000) NULL,
  CreadoPorUsuarioId INT NOT NULL, ActualizadoPorUsuarioId INT NULL, CanceladoPorUsuarioId INT NULL,
  CanceladoEnUtc DATETIME2(0) NULL, MotivoCancelacion NVARCHAR(300) NULL,
  FechaCreacion DATETIME2(0) NOT NULL CONSTRAINT DF_Eventos_FechaCreacion DEFAULT(SYSUTCDATETIME()),
  FechaActualizacion DATETIME2(0) NULL, RowVersion ROWVERSION NOT NULL,
  CONSTRAINT CK_Eventos_Estado CHECK(Estado IN(N'Pendiente',N'Confirmado',N'Cancelado')),
  CONSTRAINT CK_Eventos_Intervalo CHECK(FinLocal>InicioLocal AND FechaFinUtc>FechaInicioUtc),
  CONSTRAINT CK_Eventos_Decoracion CHECK(
   (TieneDecoracion=0 AND DecoracionInicioLocal IS NULL AND DecoracionInicioUtc IS NULL AND OcupacionInicioUtc=FechaInicioUtc) OR
   (TieneDecoracion=1 AND DecoracionInicioLocal IS NOT NULL AND DecoracionInicioUtc IS NOT NULL AND DecoracionInicioLocal<InicioLocal AND DecoracionInicioUtc<FechaInicioUtc AND OcupacionInicioUtc=DecoracionInicioUtc)),
  CONSTRAINT CK_Eventos_Finanzas CHECK(CostoBase>=0 AND HorasExtra>=0 AND CostoHoraExtra>=0 AND MontoTotal>=0 AND AnticipoMonto>=0 AND MontoPagado>=0 AND MontoPagado<=MontoTotal AND (AnticipoTipoCambio IS NULL OR AnticipoTipoCambio>0)),
  CONSTRAINT FK_Eventos_Propietarios FOREIGN KEY(PropietarioId) REFERENCES dbo.Propietarios(Id) ON DELETE NO ACTION,
  CONSTRAINT FK_Eventos_Agendas_Tenant FOREIGN KEY(PropietarioId,AgendaId) REFERENCES dbo.Agendas(PropietarioId,Id) ON DELETE NO ACTION,
  CONSTRAINT FK_Eventos_Clientes_Tenant FOREIGN KEY(PropietarioId,ClienteId) REFERENCES dbo.Clientes(PropietarioId,Id) ON DELETE NO ACTION,
  CONSTRAINT FK_Eventos_Monedas FOREIGN KEY(MonedaCodigo) REFERENCES dbo.Monedas(Codigo) ON DELETE NO ACTION,
  CONSTRAINT FK_Eventos_AnticipoMonedas FOREIGN KEY(AnticipoMonedaCodigo) REFERENCES dbo.Monedas(Codigo) ON DELETE NO ACTION,
  CONSTRAINT FK_Eventos_CreadoPor FOREIGN KEY(CreadoPorUsuarioId) REFERENCES dbo.Usuarios(Id) ON DELETE NO ACTION,
  CONSTRAINT FK_Eventos_ActualizadoPor FOREIGN KEY(ActualizadoPorUsuarioId) REFERENCES dbo.Usuarios(Id) ON DELETE NO ACTION,
  CONSTRAINT FK_Eventos_CanceladoPor FOREIGN KEY(CanceladoPorUsuarioId) REFERENCES dbo.Usuarios(Id) ON DELETE NO ACTION
 );
END;
GO
IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.Eventos') AND name=N'IX_Eventos_Agenda_Ocupacion')
 CREATE INDEX IX_Eventos_Agenda_Ocupacion ON dbo.Eventos(AgendaId,OcupacionInicioUtc) INCLUDE(FechaFinUtc,Estado,PropietarioId);
GO
IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.Eventos') AND name=N'IX_Eventos_Propietario_Cliente')
 CREATE INDEX IX_Eventos_Propietario_Cliente ON dbo.Eventos(PropietarioId,ClienteId,FechaInicioUtc DESC) INCLUDE(AgendaId,Titulo,InicioLocal,FinLocal,FechaFinUtc,Estado,MontoTotal,MontoPagado,MonedaCodigo);
GO
