# Arquitectura de ALAFE — Modelo C4

Cuatro niveles de abstracción para explicar ALAFE, de la vista general al código. Todo se basa en la revisión de solo lectura del repositorio (código fuente, scripts SQL y Dockerfiles). Lo que **no** aparece en el código no se dibuja: no hay pasarela de pago, correo externo, blob storage ni capa de repositorios.

| Nivel | Pregunta que responde | Archivo |
|---|---|---|
| 1 · Context | ¿Quién usa el sistema y con qué sistemas externos interactúa? | [`01-context.svg`](c4/01-context.svg) |
| 2 · Container | ¿Cuáles son las principales aplicaciones y almacenes de datos? | [`02-container.svg`](c4/02-container.svg) |
| 3 · Component | ¿Cómo está estructurada internamente la API .NET 10? | [`03-component.svg`](c4/03-component.svg) |
| 4 · Code | ¿Cómo están organizadas las clases, interfaces y elementos de código? | [`04-code.svg`](c4/04-code.svg) |

---

## Nivel 1 — System Context

**¿Quién usa el sistema y con qué sistemas externos interactúa?**

![Diagrama de contexto de ALAFE](01-context.svg)

```mermaid
C4Context
  title Nivel 1 — Contexto de ALAFE
  Person(propietario, "Propietario", "Titular del negocio. Se registra y administra agendas, eventos, clientes, usuarios y roles.")
  Person(colaborador, "Colaborador", "Usuario del mismo propietario con un rol. Opera según sus permisos y agendas asignadas.")
  System(alafe, "ALAFE", "Plataforma multi-tenant de agenda y gestión para albercas y salones de eventos.")
  System_Ext(railway, "Railway", "Alojamiento y proxy HTTPS.")
  System_Ext(fonts, "Google Fonts", "Fuentes DM Sans y Manrope importadas por el CSS.")
  Rel(propietario, alafe, "Usa mediante navegador", "HTTPS")
  Rel(colaborador, alafe, "Usa mediante navegador", "HTTPS")
  Rel(railway, alafe, "Aloja y enruta tráfico hacia")
  Rel(alafe, fonts, "El navegador solicita fuentes", "HTTPS")
```

> **Example:** ALAFE es una plataforma multi-tenant que usan dos tipos de personas: el **Propietario** (titular, `EsPropietario = true`) y el **Colaborador** (usuario con rol y agendas asignadas). Se accede por navegador sobre HTTPS; Railway aloja y enruta el tráfico y Google Fonts solo aporta tipografías. No hay integraciones de pago, correo ni APIs de negocio externas: los pagos se registran como movimientos dentro del propio sistema.

---

## Nivel 2 — Container

**¿Cuáles son las principales aplicaciones y almacenes de datos dentro del sistema?**

![Diagrama de contenedores de ALAFE](02-container.svg)

```mermaid
flowchart LR
  U["Propietario · Colaborador<br/>(navegador web)"]
  subgraph RW["Railway · HTTPS público + proxy"]
    subgraph ALLINONE["Contenedor Todo-en-1 · Dockerfile (una imagen)"]
      SPA["Web Application / SPA<br/>React · TypeScript · Vite · React Router<br/>(servida desde wwwroot/)"]
      API["API Backend<br/>ASP.NET Core Web API · .NET 10 · EF Core<br/>JWT Bearer · HTTP interno :8080"]
    end
    subgraph DBS["Servicio SQL Server · Dockerfile.sqlserver"]
      DB[("SQL Server 2022 Database")]
    end
  end
  U -->|"HTTPS"| SPA
  SPA -->|"fetch · JSON · Bearer + cookie (mismo origen)"| API
  API -->|"EF Core · TCP 1433 · red privada"| DB
```

> **Example:** React y la API son dos contenedores **lógicos**, pero se empaquetan en una sola imagen: ASP.NET Core sirve los archivos compilados de la SPA y los endpoints REST. La SPA guarda el access token en memoria y la API emite el refresh token en una cookie `HttpOnly`. SQL Server 2022 se despliega como servicio aparte y se conecta por red privada (TCP 1433). La edición Express y el nombre de base `ALAFE` vienen del contexto de despliegue; los Dockerfiles no permiten verificarlos.

---

## Nivel 3 — Component

**¿Cómo está estructurada internamente la API .NET 10?**

![Diagrama de componentes de la API de ALAFE](03-component.svg)

```mermaid
flowchart TD
  subgraph MW["1 · Middlewares (pipeline HTTP)"]
    direction LR
    M1["Forwarded Headers"] --> M2["ExceptionMiddleware"] --> M3["HTTPS · Static Files"] --> M4["Routing · CORS"] --> M5["Rate Limiting"] --> M6["Authentication JWT"] --> M7["Authorization"]
  end
  subgraph CT["2 · Controllers"]
    C1["AuthController"]
    C2["HealthController"]
    C3["CatalogosController"]
    C4["AgendasController"]
    C5["ConfiguracionController"]
    C6["ClientesController"]
    C7["EventosController"]
    C8["MovimientosController"]
    C9["UsuariosController"]
    C10["RolesController"]
  end
  subgraph SV["3 · Services (interfaz → implementación)"]
    S1["AuthService"]
    S2["CatalogoService"]
    S3["RolService"]
    S4["UsuarioService"]
    S5["ClienteService"]
    S6["ConfiguracionService"]
    S7["AgendaAdministrationService"]
    S8["EventoService"]
    S9["MovimientoService"]
  end
  subgraph SUP["Soporte transversal"]
    X1["ICurrentUserService"]
    X2["IAgendaAccessService"]
    X3["IJwtTokenService"]
    X4["PermissionPolicyProvider + Handler"]
    X5["EventoTimeZoneHelper"]
    X6["CurrencyConversion + Services/Rules"]
    X7["ClientActivityQuery"]
  end
  CTX["AlafeDbContext (EF Core)"]
  SQL[("SQL Server 2022")]
  MW --> CT --> SV
  SV -.->|usan| SUP
  SV --> CTX --> SQL
```

> **Example:** Cada petición atraviesa el pipeline (cabeceras reenviadas, manejo de errores, archivos estáticos, CORS, límites por IP en `/api/auth`, JWT y permisos), llega a un **Controller** y este delega en un **Service** mediante su interfaz. Los servicios usan componentes de soporte (usuario actual, acceso por agenda, zona horaria, conversión de moneda) y acceden a SQL Server **directamente** con `AlafeDbContext`: no existe una capa de repositorios.

---

## Nivel 4 — Code

**¿Cómo están organizadas las clases, interfaces y elementos de código?** Flujo seleccionado: **Eventos + Movimientos**.

![Diagrama de código: eventos y movimientos](04-code.svg)

```mermaid
classDiagram
  direction TB
  class EventosController {
    +Get(agendaId, desdeLocal, hastaLocal, incluirCancelados) List~EventoResumenDto~
    +GetById(id) EventoDetalleDto
    +Create(request) EventoDetalleDto
    +Update(id, request) EventoDetalleDto
    +Confirmar(id, request) EventoDetalleDto
    +Cancelar(id, request) EventoDetalleDto
    +Reactivar(id, request) EventoDetalleDto
    +Delete(id) IActionResult
  }
  class MovimientosController {
    +GetByEvento(eventoId) EventoMovimientosResponseDto
    +Create(eventoId, request) EventoMovimientosResponseDto
    +Anular(eventoId, movimientoId, request) EventoMovimientosResponseDto
  }
  class IEventoService {
    <<interface>>
    +GetEventosAsync(agendaId, desdeLocal, hastaLocal, incluirCancelados) List~EventoResumenDto~
    +GetEventoByIdAsync(id) EventoDetalleDto
    +CreateAsync(request) EventoDetalleDto
    +UpdateAsync(id, request) EventoDetalleDto
    +ConfirmarAsync(id, request) EventoDetalleDto
    +CancelarAsync(id, request) EventoDetalleDto
    +ReactivarAsync(id, request) EventoDetalleDto
    +DeleteAsync(id) void
  }
  class EventoService
  class IMovimientoService {
    <<interface>>
    +GetByEventoAsync(eventoId) EventoMovimientosResponseDto
    +CreateAsync(eventoId, request) EventoMovimientosResponseDto
    +AnularAsync(eventoId, movimientoId, request) EventoMovimientosResponseDto
  }
  class MovimientoService
  class ICurrentUserService {
    <<interface>>
    +UsuarioId int?
    +PropietarioId int?
    +RolId int?
    +EsPropietario bool
    +TokenVersion int?
    +IsAuthenticated bool
  }
  class IAgendaAccessService {
    <<interface>>
    +QueryAccessibleAgendas() IQueryable~Agenda~
    +QueryAccessibleAgendas(usuarioId) IQueryable~Agenda~
    +CanAccessAsync(agendaId) bool
    +GetAccessibleAgendaAsync(agendaId) Agenda
    +GetAccessibleAgendaAsync(agendaId, tracking, includeInactive) Agenda
  }
  class AgendaAccessService
  class EventoTimeZoneHelper
  class AlafeDbContext {
    +DbSet~Agenda~ Agendas
    +DbSet~Cliente~ Clientes
    +DbSet~Evento~ Eventos
    +DbSet~Movimiento~ Movimientos
    +DbSet~UsuarioAgenda~ UsuarioAgendas
    +DbSet~Usuario~ Usuarios
    +DbSet~Propietario~ Propietarios
    +DbSet~Moneda~ Monedas
  }
  class Evento {
    +int Id
    +int PropietarioId
    +int AgendaId
    +int? ClienteId
    +string Titulo
    +string Estado
    +DateTime InicioLocal
    +DateTime FinLocal
    +decimal MontoTotal
    +decimal AnticipoMonto
    +decimal MontoPagado
  }
  class Movimiento {
    +int Id
    +int PropietarioId
    +int EventoId
    +string Tipo
    +string Concepto
    +string MetodoPago
    +string MonedaCodigo
    +decimal MontoOriginal
    +decimal TipoCambio
    +decimal MontoEquivalente
    +bool Anulado
  }
  class Cliente {
    +int Id
    +int PropietarioId
    +string NombreCompleto
    +string Telefono
    +string? Correo
    +bool Activo
  }
  class Agenda {
    +int Id
    +int PropietarioId
    +string Nombre
    +string MonedaCodigo
    +string ZonaHoraria
    +bool ExigirAnticipoParaConfirmar
    +bool PermitirTraslapes
    +bool Activo
  }
  EventosController --> IEventoService
  IEventoService <|.. EventoService
  MovimientosController --> IMovimientoService
  IMovimientoService <|.. MovimientoService
  EventoService --> AlafeDbContext
  MovimientoService --> AlafeDbContext
  EventoService --> ICurrentUserService
  MovimientoService --> ICurrentUserService
  EventoService --> IAgendaAccessService
  MovimientoService --> IAgendaAccessService
  EventoService --> EventoTimeZoneHelper
  MovimientoService --> EventoTimeZoneHelper
  IAgendaAccessService <|.. AgendaAccessService
  AgendaAccessService --> AlafeDbContext
  AgendaAccessService --> ICurrentUserService
  AlafeDbContext --> Evento
  AlafeDbContext --> Movimiento
  AlafeDbContext --> Cliente
  AlafeDbContext --> Agenda
  Evento --> Agenda
  Evento --> Cliente : opcional
  Movimiento --> Evento
  Movimiento --> Agenda
```

> **Example:** `EventosController` y `MovimientosController` solo delegan en `IEventoService` / `IMovimientoService`. Sus implementaciones reciben por constructor `AlafeDbContext`, `ICurrentUserService`, `IAgendaAccessService` y `EventoTimeZoneHelper`, filtran por `PropietarioId` y por agendas accesibles, y operan sobre `Evento` y `Movimiento`. `MovimientoService` registra o anula pagos dentro de una transacción y recalcula `Evento.MontoPagado`. `Evento` no declara colección `Movimientos`: la relación se configura desde `Movimiento`.
>
> Nota: los métodos asíncronos devuelven `Task<…>` y reciben `CancellationToken`; se omiten por brevedad.
