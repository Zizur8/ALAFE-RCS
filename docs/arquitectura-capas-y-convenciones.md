# Guía de arquitectura, capas y convenciones — ALAFE

**Estado:** guía activa del repositorio (Backend actualizado en Etapa 2; estructura objetivo de Frontend programada para Etapas 3 y 4).  
**Ámbito:** guía de referencia rápida para el equipo de desarrollo al crear o revisar código en `backend/` y `frontend/`.

---

## 1. Arquitectura en capas del Backend (`backend/`)

### 1.1 Diagrama de flujo y dependencias

```mermaid
flowchart TD
    REQ["Solicitud HTTP / JSON"] --> MW["Middlewares (ExceptionMiddleware, CORS, RateLimiter, Auth/JWT)"]
    MW --> CTRL["Controllers (Ruteo HTTP + RequirePermission + Delegación)"]
    CTRL --> SVC["Services (I*Service: Reglas de negocio, Transacciones, Mapeo DTO)"]
    SVC --> SEC["Security (ICurrentUserService, IAgendaAccessService)"]
    SVC --> COMMON["Common & Data/Extensions (ForOwner, SqlAppLock, Helpers)"]
    SVC --> DB["Data (AlafeDbContext + Configurations)"]
    DB --> SQL[("SQL Server (Scripts 001..005 en UTC)")]
```

### 1.2 Responsabilidad por carpeta en `backend/`

| Carpeta | Qué debe contener | Qué NO debe contener |
|---|---|---|
| `Controllers/` | Controladores `sealed` con `[ApiController]`, rutas HTTP, atributos `[Authorize]` / `[RequirePermission("...")]` y llamadas de 1–3 líneas a `I*Service`. | Consultas LINQ, inyección de `AlafeDbContext`, transacciones o validaciones de negocio. |
| `Services/` | Interfaces `I*Service` e implementaciones `sealed` con reglas de negocio, control transaccional, cálculos monetarios y proyección/mapeo a DTOs. | `HttpContext`, `IActionResult`, `ControllerBase`, lectura directa de headers/cookies. |
| `DTOs/` | `record` inmutables de entrada (`*Request`) y salida (`*Dto`, `*Response`), agrupados por módulo (`Auth`, `Catalogos`, `Clientes`, `Configuracion`, `Eventos`, `Movimientos`, `Roles`, `Usuarios`). | Lógica de acceso a datos o entidades de EF Core expuestas directamente. |
| `Models/` | Entidades de dominio persistidas por EF Core (`Agenda`, `Cliente`, `Evento`, `Movimiento`, `Propietario`, `Usuario`, `Rol`, catálogos). | Atributos de infraestructura HTTP o lógica de presentación. |
| `Data/` | `AlafeDbContext`, `Configurations/` (`IEntityTypeConfiguration<T>`), `Extensions/` (`TenantQueryExtensions`, `SqlAppLockExtensions`), `Seed/` (`DatabaseSeeder`) y `Scripts/` (scripts SQL numerados e idempotentes). | Lógica de negocio de casos de uso o controladores. |
| `Security/` | Autenticación/autorización transversal: `ICurrentUserService`, `IAgendaAccessService`, `IJwtTokenService`, `PermissionAuthorization`, `SessionEligibility`. | Reglas financieras o de calendario. |
| `Middlewares/` | Middlewares del pipeline HTTP (`ExceptionMiddleware` para traducir excepciones a `ProblemDetails`). | Lógica específica de un endpoint. |
| `Extensions/` | Métodos `static` de registro y configuración para mantener `Program.cs` limpio (`CorsExtensions`, `RateLimitingExtensions`, `AuthenticationExtensions`, `ServiceCollectionExtensions`, `ProblemDetailsExtensions`). | Estado mutable o lógica de negocio. |
| `Common/` | Extensiones puras y utilidades compartidas entre servicios (`StringExtensions`, `DateTimeExtensions`, `CatalogValidationExtensions`). | Dependencias hacia `Controllers` o `HttpContext`. |

> **Nota sobre migraciones y repositorios:** el proyecto **no utiliza** una capa `Repositories/` adicional porque `AlafeDbContext` ya implementa los patrones *Unit of Work* y *Repository* sobre EF Core. El versionado de esquema SQL se administra mediante scripts numerados e idempotentes en `backend/Data/Scripts/` (`001`..`005`).

### 1.3 Reglas de oro del Backend

1. **Cero `AlafeDbContext` en `Controllers/`:** todo acceso a datos pasa por un servicio registrado en `ServiceCollectionExtensions`.
2. **Aislamiento multi-tenant obligatorio:** toda consulta sobre entidades de un espacio de trabajo (`Agendas`, `Clientes`, `EtiquetasCliente`, `Eventos`, `Roles`, `Usuarios`) debe encadenar `.ForOwner(ownerId)` y, en operaciones por agenda, validar acceso con `IAgendaAccessService`.
3. **Lectura sin seguimiento por defecto:** toda consulta de solo lectura debe incluir `.AsNoTracking()`.
4. **Concurrencia en operaciones críticas:** la creación/edición de horarios de eventos y el registro/anulación de movimientos deben adquirir bloqueo exclusivo con `AcquireExclusiveAppLockAsync` dentro de la transacción activa y validar `RowVersion`.
5. **Fechas siempre en UTC:** almacenar timestamps técnicos y de ocupación en UTC; convertir horas locales de cada agenda únicamente con `EventoTimeZoneHelper` usando la zona IANA de la agenda (`America/Matamoros` por defecto).
6. **Errores semánticos con `ProblemDetails`:** lanzar `ArgumentException` / `UnprocessableEntityException` (`422`), `KeyNotFoundException` (`404`), `ConflictException` (`409`), `ForbiddenAccessException` (`403`), `UnauthorizedAccessException` (`401`) o `ServiceUnavailableException` (`503`). Nunca capturar excepciones en el controlador para construir JSON manual.

---

## 2. Arquitectura en capas del Frontend (`frontend/src/`)

### 2.1 Diagrama de flujo y dependencias

```mermaid
flowchart TD
    PAGE["pages/ (Composición de ruta: Home, RegisterPage, AgendaPage)"] --> COMP["components/ (UI declarativa: agenda/, modules/, layout/)"]
    PAGE --> HOOK["features/<modulo>/ (Custom Hooks: estado y casos de uso UI)"]
    COMP --> HOOK
    HOOK --> FSVC["features/<modulo>/ o services/ (*Service.ts + types.ts)"]
    FSVC --> API["services/apiClient.ts (HTTP, Bearer Token, Refresh automático, ApiError)"]
```

### 2.2 Responsabilidad por carpeta en `frontend/src/`

| Carpeta | Responsabilidad actual y convención objetivo (Etapas 3–4) |
|---|---|
| `pages/` | Vistas de nivel de ruta (`Home.tsx`, `RegisterPage.tsx`, `AgendaPage.tsx`). Solo coordinan layout, contexto y composición de componentes; no deben hacer `fetch` directo. |
| `components/layout/` | Estructura global del espacio de trabajo (`WorkspaceLayout.tsx`, navegación lateral, barra superior). |
| `components/agenda/` | Componentes del calendario y diálogos de eventos (`EventComposer`, `EventPaymentsDialog`, `EventActionDialog`, `AgendaSettings`). *Objetivo Etapa 4:* dividir componentes de más de ~250 líneas en subcomponentes cohesivos con su propio archivo CSS. |
| `components/modules/` | Módulos administrativos (`ClientsModule`, `UsersModule`, `MovementsModule`, `ReportsModule`) y primitivos visuales compartidos (`ModuleUi.tsx`). `ModuleUi.tsx` no debe depender de `mockData.ts`. |
| `features/<modulo>/` | **Convención objetivo (Etapas 3–4):** agrupar por dominio (`eventos`, `movimientos`, y progresivamente `clientes`, `usuarios`, `roles`, `configuracion`, `catalogos`) sus tipos (`types.ts`), cliente de API (`*Service.ts`) y hooks (`use*.ts`). |
| `context/` | Estado transversal de sesión (`AuthContext.tsx`) y espacio de trabajo/agenda activa (`WorkspaceContext.tsx`). |
| `services/apiClient.ts` | Único punto de entrada HTTP (`fetch`), adjunta el JWT en memoria, ejecuta el refresh token ante `401` y normaliza errores `ProblemDetails` en `ApiError`. |

### 2.3 Reglas de oro del Frontend

1. **Nunca llamar a `fetch` fuera de `apiClient.ts`:** todos los componentes y hooks consumen funciones tipadas de `*Service.ts`.
2. **Legibilidad y tamaño de componentes:** evitar líneas JSX de más de ~120–140 caracteres (prohibido condensar formularios o modales enteros en una sola línea de >400 caracteres). Si un componente supera ~250–300 líneas, separar subcomponentes o un custom hook.
3. **Estilos planos y modulares:** respetar el diseño 100% plano (*flat design*) definido en `docs/GEMINI.md`, usar las variables CSS de `index.css` (con soporte `data-theme='dark'`) y colocar los estilos específicos de diálogos grandes en su propio archivo `.css`.
4. **Mocks aislados:** `mockData.ts` solo puede ser importado por módulos cuya integración backend esté explícitamente pendiente; nunca por componentes compartidos de UI.

---

## 3. Checklist rápido antes de abrir Pull Request o hacer Commit

- [ ] **Backend compila limpio:** `dotnet build backend/Alafe.Api.csproj --no-restore` termina con `0 Advertencia(s)` y `0 Errores`.
- [ ] **Frontend compila y pasa linter:** `npm --prefix frontend run lint` y `npm --prefix frontend run build` (`tsc -b && vite build`) terminan sin errores.
- [ ] **Controladores sin acceso a BD:** ningún archivo en `backend/Controllers/` inyecta `AlafeDbContext`.
- [ ] **Aislamiento multi-tenant verificado:** toda nueva consulta de datos del propietario usa `.ForOwner(ownerId)` o valida agenda con `IAgendaAccessService`.
- [ ] **Sin contratos rotos:** no se cambiaron rutas, códigos de `ProblemDetails` ni nombres de propiedades JSON esperadas por el frontend.
- [ ] **Código legible:** sin líneas JSX gigantes de una sola línea ni lógica duplicada entre servicios.
