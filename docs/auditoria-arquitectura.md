# Auditoría de arquitectura y código limpio — ALAFE

**Estado:** auditoría ejecutada en rama `feature/movimientos`; **Etapas 1, 2, 3 y 4 completadas**.  
**Ámbito:** backend ASP.NET Core (.NET 10), Entity Framework Core, SQL Server y frontend React + TypeScript + Vite.

---

## 1. Resumen ejecutivo

Se realizó una auditoría integral de arquitectura, separación de responsabilidades y código limpio antes del próximo commit para dejar el repositorio claro, mantenible y alineado con las convenciones de `docs/GEMINI.md`.

### Fortalezas actuales del sistema
- **Controladores delgados:** 9 de los 10 controladores en `backend/Controllers/` solo validan entrada HTTP, aplican `[RequirePermission(...)]` y delegan la operación a una interfaz `I*Service`.
- **Servicios desacoplados de HTTP:** ningún servicio en `backend/Services/` referencia `HttpContext`, `ControllerBase` ni `IActionResult`; el contexto del usuario autenticado entra exclusivamente por `ICurrentUserService`.
- **Autorización y errores centralizados:** los permisos por módulo/acción viven en `backend/Security/PermissionAuthorization.cs` y las excepciones de dominio se traducen de forma uniforme a `ProblemDetails` (RFC 9457) en `backend/Middlewares/ExceptionMiddleware.cs`.
- **Aislamiento multi-tenant explícito:** las consultas de dominio utilizan `TenantQueryExtensions.ForOwner(ownerId)` y `IAgendaAccessService`.

---

## 2. Metodología y línea base (Etapa 0)

- **Grafo de conocimiento (`graphify-out/graph.json`):** inspección de los nodos puente con mayor centralidad (`AlafeDbContext`, `EventoService`, `MovimientoService`, `ClientsModule`, `UsersModule`) y detección de acoplamientos entre capas.
- **Análisis estático y búsqueda estructural:** escaneo automatizado de referencias directas a `AlafeDbContext` en controladores, uso de `apiClient`/`fetch` en páginas/componentes, duplicación de utilidades, acoplamiento con `mockData.ts` y líneas JSX de más de 400 caracteres.
- **Línea base de compilación:**
  - Backend (`dotnet build backend/Alafe.Api.csproj --no-restore`): **0 advertencias, 0 errores**.
  - Frontend (`npm --prefix frontend run lint` y `npm --prefix frontend run build`): **0 errores, 30 advertencias** en `oxlint`; build de producción en Vite exitoso.

---

## 3. Matriz de hallazgos

| ID | Severidad | Ubicación | Problema detectado | Recomendación | Etapa | Estado |
|---|---|---|---|---|---|---|
| **B1** | **Mayor** | `backend/Controllers/CatalogosController.cs:13-29` | Único controlador que inyecta `AlafeDbContext` directamente y ejecuta consultas LINQ (`Planes`, `Paises`, `Monedas`). | Extraer `ICatalogoService` y `CatalogoService` en `backend/Services/` y delegar desde el controlador. | Etapa 2 | **Resuelto (Etapa 2)** |
| **B2** | **Mayor** | `backend/Program.cs:1-253` | Archivo de arranque monolítico (253 líneas) que mezcla CORS + helpers de red LAN, rate limiting, validación JWT con consulta a BD (`OnTokenValidated`), registro de servicios DI y `UseStatusCodePages`. | Extraer métodos de extensión cohesivos en `backend/Extensions/` (`CorsExtensions`, `RateLimitingExtensions`, `AuthenticationExtensions`, `ServiceCollectionExtensions`, `ProblemDetailsExtensions`). | Etapa 2 | **Resuelto (Etapa 2)** |
| **B3** | **Mayor** | `ClienteService.cs:181`, `EventoService.cs:246-254,298-304`, `MovimientoService.cs:236-248,256-273` | Duplicación de utilidades (`Normalize`/`NormalizeOptional`, `TruncateToSeconds`) y del comando SQL `sys.sp_getapplock` entre `EventoService` y `MovimientoService`. `DecodeRowVersion` tiene firmas distintas (`string` vs `string?`). | Extraer `StringExtensions.NormalizeOptional`, `DateTimeExtensions.TruncateToSeconds` en `backend/Common/` y `SqlAppLockExtensions.AcquireExclusiveAppLockAsync` en `backend/Data/Extensions/`. Conservar `DecodeRowVersion` local en cada servicio para no alterar su contrato de nulabilidad. | Etapa 2 | **Resuelto (Etapa 2 — parcial en `DecodeRowVersion` por diseño)** |
| **B4** | **Menor** | `ClienteService.cs:162-166`, `UsuarioService.cs:162-167` | Método privado `EnsurePhoneCountryAsync` duplicado con cuerpo, consulta y mensajes de `ArgumentException` idénticos. (`ConfiguracionService.EnsureActiveCountryAsync` usa mensajes distintos). | Unificar la validación de país de teléfono en `backend/Common/CatalogValidationExtensions.cs` para `ClienteService` y `UsuarioService`, manteniendo `ConfiguracionService` intacto. | Etapa 2 | **Resuelto (Etapa 2)** |
| **B5** | **Observación** | `backend/Services/*Service.cs` (`ToDto`, `ToResponse`) | Mapeadores privados estáticos dentro de cada servicio. | Mantenerlos locales mientras pertenezcan a un solo agregado; mover a `backend/Mappings/` únicamente cuando un mapeo se comparta entre dos o más servicios. | Guía | Documentado |
| **B6** | **Menor** | `backend/Services/ApplicationExceptions.cs`, `backend/Services/EventoTimeZoneHelper.cs` | Clases transversales de excepciones y zonas horarias ubicadas dentro de `Services/` aunque no son servicios de aplicación. | En una etapa futura, reubicar en `backend/Common/Exceptions/` y `backend/Common/Time/` (pospuesto para no alterar namespaces en todo el proyecto en este corte). | Futuro | Documentado |
| **B7** | **Menor** | `backend/Repositories/.gitkeep`, `backend/Data/Migrations/.gitkeep` | `backend/Repositories/` está vacía y sugiere un patrón Repository redundante sobre EF Core `DbContext`. `Data/Migrations/` está vacía porque el esquema se versiona con scripts SQL idempotentes en `Data/Scripts/`. | Eliminar `backend/Repositories/` para evitar confusión arquitectónica y documentar en la guía que `Data/Scripts/` es la fuente de verdad de esquema SQL. | Etapa 2 | **Resuelto (Etapa 2)** |
| **B8** | **Observación** | `ConfiguracionService.cs` (325 L), `EventoService.cs` (320 L), `MovimientoService.cs` (283 L) | Servicios principales con alta densidad de reglas, validaciones y cálculos monetarios. | Evaluar extracción futura de calculadoras/validadores de dominio puros (ej. `EventoMoneyCalculator`). | Futuro | Documentado |
| **F1** | **Mayor** | `frontend/src/services/*` vs `frontend/src/features/{eventos,movimientos}/*` | Coexisten dos convenciones de carpetas para servicios de datos y tipos (`src/services/` plano frente a `src/features/<modulo>/`). | Unificar bajo `frontend/src/features/<modulo>/` (`*Service.ts`, hooks) y dejar `apiClient.ts` como única infraestructura HTTP en `src/services/`. | Etapa 3 | **Resuelto (Etapa 3)** |
| **F2** | **Menor** | `frontend/src/components/modules/ModuleUi.tsx:2` | Componente visual compartido (`ModuleUi.tsx`) importa el tipo `BadgeTone` desde `mockData.ts`, acoplando la librería de UI con datos de demostración. | Definir y exportar `BadgeTone` directamente desde `ModuleUi.tsx` y que `mockData.ts` lo consuma desde ahí. | Etapa 3 | **Resuelto (Etapa 3)** |
| **F3** | **Mayor** | `frontend/src/components/agenda/EventComposer.tsx` (432 L, 15 líneas >400 chars) | Componente extenso que concentra carga de catálogos, estado del formulario, cálculos de costos/anticipo, selector combobox de cliente y alta rápida de cliente. | Extraer subcomponentes (`EventScheduleSection`, `EventClientSection`, `EventFinanceAside`) dejando `EventComposer` como coordinador. | Etapa 4 | **Resuelto (Etapa 4)** |
| **F4** | **Mayor** | `ClientsModule.tsx` (14 líneas >400 chars), `UsersModule.tsx` (12), `AgendaSettings.tsx` (8), `AgendaPage.tsx` (4), `EventActionDialog.tsx` (2) | Bloques grandes de JSX condensados en una sola línea que dificultan la revisión de código en PRs. | Formatear JSX multilínea en todos los módulos y diálogos (0 líneas >400 caracteres). | Etapa 4 | **Resuelto (Etapa 4)** |
| **F5** | **Menor** | `frontend/src/pages/AgendaPage.tsx:11,28` | La página invoca `getConfiguracionAgenda` directamente en un `useEffect` en lugar de usar un hook de feature como `useEventosAgenda`. | Extraer `useConfiguracionAgenda` en `frontend/src/features/configuracion/` para mantener `AgendaPage` enfocada en composición de vista. | Etapa 3 | **Resuelto (Etapa 3)** |
| **F6** | **Mayor** | `frontend/src/pages/AgendaPage.css` (997 L) | Hoja de estilos monolítica que combina calendario, tarjetas de eventos, vista previa y todo el modal `EventComposer`, con bloques `@media` repetidos. | Extraer `EventComposer.css` (233 L) junto al componente y reducir `AgendaPage.css` a 673 L. | Etapa 4 | **Resuelto (Etapa 4)** |
| **F7** | **Menor** | `WorkspaceContext.tsx`, `EventComposer.tsx`, `Home.tsx`, `ClientsModule.tsx`, `UsersModule.tsx`, `AgendaSettings.tsx`, `EventPaymentsDialog.tsx`, `RegisterPage.tsx` | 30 advertencias iniciales en `oxlint` (`only-export-components`, `set-state-in-effect`, `exhaustive-deps`, `no-useless-escape`, `purity`, `File is too long`). | Reducidas de **30 a 6** (0 errores y 0 advertencias en componentes, páginas y hooks). | Etapa 3/4 | **Resuelto (Etapas 3 y 4)** |
| **F8** | **Observación** | `MovementsModule.tsx`, `ReportsModule.tsx` | Módulos del menú lateral que aún consumen `mockData.ts` (vistas globales aún en maqueta mientras el libro mayor real ya opera por evento en `EventPaymentsDialog`). | Mantener `mockData.ts` aislado únicamente en estos dos módulos hasta que se conecten sus endpoints globales. | Futuro | Documentado |

---

## 4. Revisión de aislamiento Multi-Tenant en consultas (`backend/Services/*.cs`)

Se auditaron todas las expresiones `db.(Eventos|Clientes|Agendas|Movimientos|Usuarios|Roles|EtiquetasCliente)` en `backend/Services/`:

- **Consultas con `ForOwner(ownerId)` o filtro explícito `PropietarioId == ownerId`:**
  - `ClienteService.cs`: líneas 20, 55, 78, 96, 101, 103, 118, 126, 134, 137, 147, 156, 171 (todas filtradas por propietario).
  - `ConfiguracionService.cs`: líneas 150, 166, 191, 202, 211, 240, 265, 280 (todas filtradas por propietario).
  - `EventoService.cs`: líneas 26, 39, 48, 142, 224 (`m.PropietarioId == ownerId`), 233, 239 (todas filtradas por propietario + agendas accesibles).
  - `MovimientoService.cs`: líneas 20, 26 (`m.PropietarioId == ownerId`), 56, 188, 192 (`m.PropietarioId == ownerId`), 232 (`m.PropietarioId == ownerId`).
  - `RolService.cs`: líneas 19, 33, 49 (`ForOwner(ownerId)`), 54, 71, 82, 85, 106, 120.
  - `UsuarioService.cs`: líneas 19, 97, 141, 158, 171, 185, 198, 213.
- **Consultas globales por diseño (revisar manualmente al evolucionar a multi-BD):**
  - `AuthService.cs:21,45,92` y `UsuarioService.cs:74`: búsqueda de `db.Usuarios` por `Correo` sin `ForOwner` porque el correo electrónico es único a nivel global en el sistema (`UQ_Usuarios_Correo`) y el login ocurre antes de conocer el `PropietarioId`.
  - `AuthService.cs:161,180`: `LogoutAsync` y `GetMeAsync` filtran por `u.Id == usuarioId` (extraído del `ICurrentUserService` ya validado en `OnTokenValidated`).

---

## 5. Plan de trabajo por etapas

1. **Etapa 1 — Reporte de auditoría y guía de arquitectura (Completada):**
   - Publicación de `docs/auditoria-arquitectura.md` y `docs/arquitectura-capas-y-convenciones.md`.
2. **Etapa 2 — Refactor estructural de Backend sin cambios de contrato (Completada):**
   - Extracción de `ICatalogoService` / `CatalogoService` y adelgazamiento de `CatalogosController` (**B1**).
   - Modularización de `Program.cs` hacia `backend/Extensions/` (**B2**).
   - Extracción de `StringExtensions`, `DateTimeExtensions`, `CatalogValidationExtensions` en `backend/Common/` y `SqlAppLockExtensions` en `backend/Data/Extensions/` (**B3**, **B4**).
   - Eliminación de carpeta vacía `backend/Repositories/` (**B7**).
3. **Etapa 3 — Limpieza de capas y servicios en Frontend (Siguiente turno):**
   - Desacoplar `ModuleUi.tsx` de `mockData.ts` (**F2**).
   - Extraer hook `useConfiguracionAgenda` para `AgendaPage.tsx` (**F5**).
   - Ordenar la convención de servicios/features (**F1**) y corregir advertencias de `oxlint` asociadas (**F7**).
4. **Etapa 4 — Modularización de componentes grandes y CSS en Frontend (Turno posterior):**
   - Dividir `EventComposer.tsx` en subcomponentes + hook y extraer `EventComposer.css` desde `AgendaPage.css` (**F3**, **F6**).
   - Formatear JSX multilínea y extraer subcomponentes en `ClientsModule.tsx`, `UsersModule.tsx` y `AgendaSettings.tsx` (**F4**, **F7**).

---

## 6. Criterios de verificación aplicados en Etapa 2

- `dotnet build backend/Alafe.Api.csproj --no-restore` compila con **0 advertencias y 0 errores**.
- `grep -n "AlafeDbContext" backend/Controllers/*.cs` devuelve **0 coincidencias** (ningún controlador depende de `AlafeDbContext`).
- `backend/Program.cs` reducido de **253 líneas a ~50 líneas**, conservando exactamente el mismo orden de middlewares y políticas.
- `grep -rn "sp_getapplock" backend/ --include=*.cs` devuelve únicamente `backend/Data/Extensions/SqlAppLockExtensions.cs`.
- `grep -n "private static string? Normalize" backend/Services/*.cs` devuelve **0 coincidencias**.
