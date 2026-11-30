# Arquitectura futura: aislamiento de base de datos (Multi-Tenant Híbrido Pool + Silo)

**Estado:** propuesta de arquitectura documentada para implementación futura (fuera del alcance de la entrega actual).  
**Ámbito:** backend ASP.NET Core (.NET 10), Entity Framework Core, SQL Server, autenticación JWT/Refresh, despliegue y frontend React.  
**Propósito:** establecer el diseño técnico y el plan por fases para permitir que ALAFE opere simultáneamente con una base de datos multi-tenant compartida (*Pool*) y bases de datos aisladas dedicadas (*Silo*) para clientes que negocien aislamiento físico por políticas de seguridad, cumplimiento o volumen.

---

## 1. Contexto y problema de negocio

Actualmente ALAFE está diseñado bajo un modelo **SaaS multi-tenant con base de datos compartida** (aislamiento lógico por `PropietarioId`). Este modelo es ideal para costos bajos y operación ágil en la mayoría de los clientes (PYMES, salones, quintas, albercas, negocios de renta de espacios).

Sin embargo, al negociar con clientes corporativos o con requisitos estrictos de seguridad y gobernanza de datos, es común que soliciten:

1. Mantener todos sus datos en una **base de datos físicamente aislada** (propia del cliente, alojada por ALAFE o en su propia nube/servidor).
2. Garantizar que ningún error de consulta pueda exponer información de otro `Propietario`.
3. Contar con respaldos, ventanas de mantenimiento, retención o cifrado independientes.

Este documento analiza qué tan preparada está la arquitectura actual del proyecto y define cómo evolucionarla sin reescribir la lógica de negocio.

---

## 2. Diagnóstico de la arquitectura actual

**Conclusión:** el dominio de ALAFE es **altamente compatible** con bases de datos aisladas, pero la capa de infraestructura (conexión, autenticación e inicialización) está acoplada a una única base de datos.

### 2.1 Fortalezas existentes (no requieren reescritura)

- **`DbContext` único y con alcance `Scoped`:** todos los servicios (`AuthService`, `EventoService`, `MovimientoService`, `ClienteService`, `ConfiguracionService`, `UsuarioService`, `RolService`, `PermissionAuthorizationHandler`) reciben `AlafeDbContext` por inyección de dependencias (`backend/Data/AlafeDbContext.cs`). No existen conexiones globales ni consultas entre bases de datos.
- **Esquema relacional compatible 1:1 en modo aislado:** el filtrado por `PropietarioId` (`backend/Data/Extensions/TenantQueryExtensions.cs`) permite reutilizar exactamente el mismo esquema SQL (`001`..`005`) en una BD dedicada que simplemente contiene un único `Propietario`.
- **Bloqueos transaccionales compatibles:** el uso de `sys.sp_getapplock` en `backend/Services/EventoService.cs` y `backend/Services/MovimientoService.cs` se ejecuta dentro de la transacción y base de datos activa; en una BD aislada opera igual y sin contención con otros clientes.
- **Scripts SQL idempotentes y catálogo controlado:** los scripts en `backend/Data/Scripts/` y `DatabaseSeeder.EnsureCatalogsAsync()` (`backend/Data/Seed/DatabaseSeeder.cs`) permiten aprovisionar bases nuevas de forma repetible.

### 2.2 Puntos rígidos actuales (acoplamientos a resolver)

| # | Acoplamiento | Ubicación actual | Impacto en modo multi-BD |
|---|---|---|---|
| 1 | Cadena de conexión fija al arranque | `backend/Program.cs` (`AddDbContext<AlafeDbContext>`) | Toda la instancia de la API apunta únicamente a `DefaultConnection`. |
| 2 | Login y Refresh sin contexto previo de BD | `backend/Services/AuthService.cs` (`LoginAsync`, `RefreshAsync`) | La API busca por `Correo` o por `TokenHash` sin saber aún si el usuario vive en la BD compartida o en una BD dedicada. |
| 3 | JWT sin identificador de tenant/BD | `backend/Security/JwtTokenService.cs` y `backend/Program.cs` (`OnTokenValidated`) | El JWT solo incluye `sub`, `tv` y `jti`. Como una BD aislada también tendrá `Usuario.Id = 1`, existe riesgo de colisión si el token no se amarra a un identificador de tenant (`tid`). |
| 4 | Catálogos y operación en el mismo contexto | `backend/Data/AlafeDbContext.cs` | Cada BD aislada debe mantener sincronizados `Monedas`, `Paises`, `Planes` y `Permisos` junto con la misma versión de esquema que la API. |
| 5 | Seeding y migraciones sobre una sola BD | `backend/Program.cs` y `backend/Data/Scripts/` | No existe aún un runner/migrador en flota que aplique nuevos scripts SQL a todas las BDs dedicadas en cada despliegue. |
| 6 | Frontend sin contexto de tenant explícito | `frontend/src/services/apiClient.ts` | El cliente consume un único `VITE_API_BASE_URL` y no envía contexto de tenant (salvo que se resuelva por subdominio). |

---

## 3. Evaluación de estrategias de arquitectura

| Estrategia | Descripción | Cambios de código | Ventajas | Desventajas |
|---|---|---|---|---|
| **Opción A — Silo Deployment (Instancia dedicada)** | Desplegar una instancia dedicada de la misma API (Docker) + BD SQL Server propia + `Jwt:Key` propia + subdominio (`cliente.alafe.mx`). | **Casi 0%** (configuración y CI/CD) | Máximo aislamiento (cómputo, memoria, red, secretos y BD). Ideal para auditorías estrictas o BD en red del cliente. | Costo operativo y de infraestructura lineal por cada cliente dedicado. |
| **Opción B — Híbrida Pool + Silo (Control Plane)** *(Recomendada a mediano plazo)* | Una misma API atiende la BD multi-tenant (`SharedPool`) y las BDs dedicadas (`DedicatedDb`), guiada por una BD ligera de control (`ControlDb`). | **Moderados** (Middleware, `ITenantContext`, JWT `tid`, migrador) | Un solo despliegue de API. Permite ofrecer “BD dedicada” como plan Enterprise y migrar clientes de Pool a Silo. | Requiere gestionar `ControlDb`, secretos de conexión y migraciones en flota. |
| **Opción C — Split DbContext (Auth central + Datos aislados)** | Mantener `Usuarios` y `Propietarios` en BD central y mover solo `Clientes`/`Eventos`/`Movimientos` a BD del cliente. | **Muy altos** | Login global inmediato. | **Descartada:** rompe llaves foráneas críticas (`CreadoPorUsuarioId`, `RegistradoPorUsuarioId`, `UsuarioAgendas`) y transacciones ACID entre identidad y operación. |

### Regla de decisión comercial vs. técnica

- **De 1 a 5 clientes dedicados (o si el cliente exige BD en su propia red/VPC):** aplicar **Opción A (Silo Deployment)**. Sale en horas y reduce la latencia de red al desplegar el contenedor de la API cerca de su BD.
- **Cuando “BD aislada” sea un tier recurrente administrado por ALAFE:** implementar **Opción B (Híbrida Pool + Silo)**.

---

## 4. Diseño técnico objetivo: Arquitectura Híbrida (Pool + Silo)

### 4.1 Vista de flujo por solicitud

```mermaid
flowchart LR
    U["Navegador / Frontend React"] -->|"Host: cliente-x.alafe.mx o app.alafe.mx"| MW["TenantResolutionMiddleware"]
    MW -->|"Consulta caché / ControlDb"| CTRL[("ControlDb + Key Vault")]
    MW -->|"Popula Scoped ITenantContext"| AUTH["JWT OnTokenValidated (valida claim tid)"]
    AUTH --> DB["AlafeDbContext (ConnectionString dinámica)"]
    DB -->|"IsolationMode = SharedPool"| POOL[("BD Multi-Tenant Compartida")]
    DB -->|"IsolationMode = DedicatedDb"| SILO[("BD Aislada Cliente X")]
```

### 4.2 Modelo de la base de control (`ControlDb`)

La `ControlDb` **no almacena datos de negocio** (ni clientes, ni eventos, ni pagos). Solo mantiene el directorio mínimo de enrutamiento:

```sql
CREATE TABLE dbo.Tenants (
    TenantKey               NVARCHAR(64)  NOT NULL PRIMARY KEY, -- ej. 'shared-pool', 'quinta-aurora'
    IsolationMode           NVARCHAR(20)  NOT NULL,             -- 'SharedPool' | 'DedicatedDb'
    ConnectionSecretName    NVARCHAR(128) NOT NULL,             -- Nombre del secreto en Key Vault / Secrets Manager
    SchemaVersion           NVARCHAR(32)  NOT NULL,             -- ej. '005_Movimientos'
    Activo                  BIT           NOT NULL DEFAULT 1,
    FechaCreacionUtc        DATETIME2(3)  NOT NULL DEFAULT SYSUTCDATETIME(),
    FechaActualizacionUtc   DATETIME2(3)  NULL
);

CREATE TABLE dbo.TenantHosts (
    Host                    NVARCHAR(255) NOT NULL PRIMARY KEY, -- ej. 'aurora.alafe.mx'
    TenantKey               NVARCHAR(64)  NOT NULL
        CONSTRAINT FK_TenantHosts_Tenants REFERENCES dbo.Tenants(TenantKey)
);

-- Opcional: únicamente si se decide soportar login unificado en app.alafe.mx sin subdominios
CREATE TABLE dbo.UserTenantDirectory (
    CorreoHash              VARBINARY(32) NOT NULL PRIMARY KEY, -- SHA-256 del correo normalizado
    TenantKey               NVARCHAR(64)  NOT NULL
        CONSTRAINT FK_UserTenantDirectory_Tenants REFERENCES dbo.Tenants(TenantKey),
    FechaActualizacionUtc   DATETIME2(3)  NOT NULL DEFAULT SYSUTCDATETIME()
);
```

> **Regla de seguridad:** jamás almacenar cadenas de conexión con contraseñas en texto plano dentro de `ControlDb`. `ControlDb` solo guarda `ConnectionSecretName`, y el backend resuelve la cadena real desde Azure Key Vault, AWS Secrets Manager o variables de entorno cifradas, manteniéndola en caché en memoria con TTL corto.

### 4.3 Contratos principales en el Backend (.NET 10)

1. **`ITenantContext` (Scoped):**
   - `string TenantKey` (valor por defecto: `"shared-pool"`).
   - `TenantIsolationMode IsolationMode` (`SharedPool` | `DedicatedDb`).
   - `string ConnectionString`.
   - `bool IsResolved`.

2. **`TenantResolutionMiddleware`:**
   - Se ejecuta **antes** de `app.UseAuthentication()` y `app.UseAuthorization()`.
   - Resuelve el `TenantKey` a partir del `Host` (subdominio) o, en entornos de desarrollo, un header controlado.
   - Si el tenant no existe o está inactivo, devuelve `404` / `403` en formato `ProblemDetails` antes de tocar cualquier base de datos operativa.

3. **Registro dinámico de `AlafeDbContext` en `backend/Program.cs`:**
   ```csharp
   builder.Services.AddDbContext<AlafeDbContext>((sp, options) =>
   {
       var tenant = sp.GetRequiredService<ITenantContext>();
       options.UseSqlServer(tenant.ConnectionString);
   });
   ```
   - `SqlClient` mantiene automáticamente un **connection pool separado por cada cadena de conexión**, sin mezclar conexiones entre BDs.
   - Se recomienda definir `Max Pool Size` por cliente dedicado en la cadena de conexión para evitar que un tenant agote las conexiones de SQL Server.

4. **Endurecimiento del JWT y sesiones:**
   - Incluir el claim `tid` (`TenantKey`) en `JwtTokenService.GenerateAccessToken`.
   - En `OnTokenValidated` (`backend/Program.cs`), validar de forma estricta:
     ```csharp
     var tokenTenant = principal?.FindFirst("tid")?.Value;
     if (!string.Equals(tokenTenant, tenantContext.TenantKey, StringComparison.Ordinal))
     {
         context.Fail("El token no pertenece al espacio de trabajo actual.");
         return;
     }
     ```
   - Incluir `TenantKey` en `AuthenticatedUserContext` y exponerlo en `ICurrentUserService` para trazabilidad y logs estructurados.

### 4.4 Estrategia de acceso: Subdominio vs. Login único

| Enfoque | Cómo entra el cliente dedicado | Impacto en Cookies / Refresh / Login | Recomendación |
|---|---|---|---|
| **Subdominio por cliente** (`empresa.alafe.mx`) | Cada cliente con BD aislada accede por su subdominio propio; los clientes multi-tenant usan `app.alafe.mx`. | **Óptimo:** la cookie HttpOnly del `RefreshToken` queda aislada por origen, `Login` y `Refresh` saben la BD desde el primer byte y no hace falta `UserTenantDirectory`. | **Opción recomendada.** |
| **Login unificado** (`app.alafe.mx`) | Todos entran a la misma URL; el backend busca el correo en `UserTenantDirectory` y el refresh token debe prefijarse o ir acompañado de `tid`. | Mayor complejidad: exige mantener sincronizado `UserTenantDirectory` al crear/editar/eliminar usuarios en cualquier BD y manejar conflictos de correo entre clientes aislados. | Usar solo si el producto exige explícitamente una sola URL sin subdominios. |

---

## 5. Seguridad, red y escenarios de hospedaje

### Escenario 1: BD aislada alojada en la infraestructura de ALAFE
- Cada cliente dedicado tiene su propia BD (o instancia SQL Server) con credenciales SQL exclusivas de mínimo privilegio (sin acceso a otras BDs del mismo servidor).
- Cifrado en reposo (TDE) y en tránsito (`Encrypt=True; TrustServerCertificate=False`).
- Políticas de respaldo y retención configurables por BD.

### Escenario 2: BD alojada en la nube o servidor del cliente (*BYODB*)
- Exige conectividad privada segura (**VPN Site-to-Site**, **Azure Private Link** o **AWS PrivateLink**); nunca exponer el puerto 1433 a internet público.
- La latencia entre la API y SQL Server afecta directamente el rendimiento de EF Core y el tiempo de retención de `sp_getapplock`.
- **Recomendación:** si el cliente exige alojar la BD en su propia nube o data center, preferir **Opción A (desplegar el contenedor de la API dentro de la misma red/región del cliente)** en lugar de cruzar internet desde la API multi-tenant.

---

## 6. Migraciones en flota y transición *Pool ↔ Silo*

### 6.1 Migrador de flota (CI/CD)
Antes de desplegar una nueva versión de la API que dependa de un script SQL nuevo (ej. `006_...sql`):
1. Crear un comando/herramienta (`Alafe.Migrator` o modo `--migrate-all` en CLI) que lea todos los tenants activos en `ControlDb`.
2. Por cada BD (incluyendo `shared-pool` y cada `DedicatedDb`):
   - Aplicar los scripts SQL pendientes de forma idempotente.
   - Ejecutar `DatabaseSeeder.EnsureCatalogsAsync()` para sincronizar `Monedas`, `Paises`, `Planes` y `Permisos`.
   - Actualizar `Tenants.SchemaVersion` en `ControlDb`.
3. Si alguna BD falla, detener el rollout o aislar ese tenant en modo mantenimiento sin afectar a los demás.

### 6.2 Migración de un cliente existente (*SharedPool → DedicatedDb*)
Cuando un cliente comienza en el plan multi-tenant y luego contrata BD aislada:
1. Aprovisionar la nueva BD ejecutando `001..00N` + `EnsureCatalogsAsync()`.
2. Poner al `Propietario` temporalmente en modo solo lectura / mantenimiento.
3. Exportar e insertar transaccionalmente todas las filas del `PropietarioId` respetando el orden de dependencias:
   - `Propietarios` → `ConfiguracionesPropietario` → `Roles` → `RolPermisos` → `Usuarios` → `Agendas` → `AgendaHorariosDefault` → `UsuarioAgendas` → `EtiquetasCliente` → `Clientes` → `ClienteEtiquetas` → `Eventos` → `Movimientos`.
4. Verificar conteos y sumatorias financieras (`SUM(MontoBase)` en `Movimientos`, `MontoPagado` en `Eventos`).
5. Actualizar el ruteo en `ControlDb` (`TenantHosts` / `Tenants`) e invalidar `TokenVersion` de los usuarios para forzar nuevo login con claim `tid`.
6. Archivar y purgar (tras ventana de respaldo) los registros antiguos del pool compartido.

---

## 7. Plan de implementación por fases (hoja de ruta)

| Fase | Objetivo | Entregables clave | Riesgo |
|---|---|---|---|
| **Fase 0 — Respuesta comercial inmediata** | Atender al primer cliente Enterprise sin modificar código. | Plantilla Docker Compose / Infraestructura para instancia dedicada (API + SQL Server + `Jwt:Key` + subdominio). | Muy bajo |
| **Fase 1 — Abstracción de conexión** | Preparar la API para conexión dinámica sin cambiar el comportamiento actual. | `ITenantContext`, `ITenantResolver` (default a `DefaultConnection`), actualización de `AddDbContext` en `Program.cs`. | Bajo |
| **Fase 2 — Seguridad multi-BD** | Evitar colisiones de identidad y blindar sesiones. | Claim `tid` en `JwtTokenService`, validación estricta en `OnTokenValidated`, `TenantResolutionMiddleware` por subdominio y política CORS dinámica. | Medio |
| **Fase 3 — Control Plane y Migrador** | Administrar múltiples BDs de forma automatizada. | Esquema `ControlDb`, integración con Key Vault / Secrets Manager, CLI/job de migración en flota y health check por tenant. | Medio |
| **Fase 4 — Migración Pool → Silo** | Permitir upgrades comerciales sin pérdida de historial. | Herramienta de extracción/carga por `PropietarioId`, script de auditoría de saldos e integridad y guía de rollback. | Medio-Alto |

---

## 8. Criterios de verificación al implementar

Cuando se ejecute este plan en el futuro, la implementación solo se considerará lista si supera las siguientes pruebas:

1. **Aislamiento total de tokens:** un JWT emitido para `Usuario.Id = 1` en `shared-pool` es rechazado con `401` al enviarse contra `cliente-x.alafe.mx` (y viceversa).
2. **Aislamiento de Refresh Tokens:** rotar o revocar una sesión en un tenant no afecta ni puede resolverse desde otra BD.
3. **Paridad funcional:** crear eventos con empalme (`sp_getapplock`), registrar anticipos/pagos/devoluciones en `Movimientos` y gestionar clientes/roles funciona de forma idéntica en `SharedPool` y en `DedicatedDb`.
4. **Cero secretos en texto plano:** ninguna connection string con credenciales aparece en `ControlDb`, logs, ni respuestas `ProblemDetails`.
5. **Migración repetible:** el migrador en flota puede ejecutarse dos veces seguidas sobre `shared-pool` y una `DedicatedDb` sin errores ni duplicados.
