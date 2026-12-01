# ALAFE

- **`/backend`** — API REST construida con **ASP.NET Core Web API (.NET 10)**, Entity Framework Core (SQL Server) y autenticación **JWT**.
- **`/frontend`** — SPA construida con **React 19 + TypeScript + Vite** y enrutamiento con `react-router-dom`.

---

## Estructura del repositorio

```
.
├── backend/                      # API ASP.NET Core (.NET 10)
│   ├── Controllers/              # Controladores (HealthController → GET /api/health)
│   ├── Services/                 # Servicios de negocio
│   ├── Repositories/             # Acceso a datos
│   ├── Data/                     # AlafeDbContext + configuraciones IEntityTypeConfiguration
│   │   └── Migrations/           # Migraciones de EF Core
│   ├── Models/                   # Entidades de dominio
│   ├── DTOs/                     # Contratos de entrada/salida
│   ├── Middlewares/              # ExceptionMiddleware (errores JSON uniformes)
│   ├── Properties/launchSettings.json
│   ├── appsettings.json          # Configuración base
│   └── appsettings.Example.json  # Plantilla con placeholders (sin secretos)
│
├── frontend/                     # SPA React 19 + TypeScript + Vite
│   └── src/
│       ├── pages/                # Login, MainAppAgenda, Clientes, PermisosUsuarios, Configuracion
│       ├── components/           # Layout (menú lateral/superior responsivo)
│       ├── services/             # apiClient.ts (HTTP centralizado + Bearer token)
│       ├── context/              # AuthContext.tsx
│       ├── routes/               # ProtectedRoute.tsx
│       ├── hooks/                # Hooks personalizados
│       └── types/                # Tipos compartidos
│
├── docs/c4/                      # Diagramas C4 (Contexto y Contenedores)
├── .github/workflows/ci.yml      # CI: build backend + frontend (push/PR a main y develop)
├── .gitignore
└── README.md
```

---

## Requisitos

- .NET SDK **10.x**
- Node.js **LTS** (v20+) y npm
- SQL Server (local o remoto) para la capa de datos

---

## Ejecución local

### 1. Backend (API)

Configura la conexión SQL y la clave JWT con una de las opciones de [configuración local](#configuración-y-secretos).

```bash
cd backend
dotnet restore
dotnet run --launch-profile http
```

### 2. Frontend (SPA)

```bash
cd frontend
cp .env.example .env        
npm ci
npm run dev                 
```


### 3. Compilación de verificación

```bash
dotnet build --configuration Release   # desde /backend
npm run build                          # desde /frontend
```

---

## Configuración y secretos

**No pongas credenciales en `backend/appsettings.json`.** Para desarrollo local, usa una de estas opciones.

- Copia `backend/appsettings.Example.json` a `backend/appsettings.Development.json`, que Git ignora. Sustituye los marcadores de `ConnectionStrings:DefaultConnection` y `Jwt:Key`. La clave debe ser aleatoria y tener al menos 32 bytes UTF-8. Si necesitas un origen CORS adicional, sustituye el marcador en `Cors:AllowedOrigins` por su URL. En desarrollo, `http://localhost:5173` ya está permitido, así que puedes dejar ese arreglo vacío.
- Usa `dotnet user-secrets` para guardar los valores fuera del repositorio. Desde la raíz del repositorio, sustituye los marcadores en estos comandos.

  ```bash
  dotnet user-secrets set 'ConnectionStrings:DefaultConnection' '<CADENA_DE_CONEXION_SQL_LOCAL>' --project backend/Alafe.Api.csproj
  dotnet user-secrets set 'Jwt:Key' '<CLAVE_JWT_LOCAL_ALEATORIA_DE_AL_MENOS_32_BYTES_UTF8>' --project backend/Alafe.Api.csproj
  # Solo para un origen adicional
  dotnet user-secrets set 'Cors:AllowedOrigins:0' 'https://<DOMINIO_FRONTEND_LOCAL_ADICIONAL>' --project backend/Alafe.Api.csproj
  ```

Git también ignora `.env` y `.env.local`.

### Producción en Azure App Service Linux

Configura estas variables en App Service.

| Variable | Valor |
|----------|-------|
| `ASPNETCORE_ENVIRONMENT` | `Production` |
| `ConnectionStrings__DefaultConnection` | Cadena de conexión de Azure SQL con cifrado y validación del certificado |
| `Jwt__Key` | Clave aleatoria de al menos 32 bytes UTF-8 |
| `Jwt__Issuer` | Emisor de los tokens, por ejemplo `Alafe.Api` |
| `Jwt__Audience` | Audiencia de los tokens, por ejemplo `Alafe.Web` |
| `Cors__AllowedOrigins__0` | Origen HTTPS del frontend, sin ruta ni barra final |

La API procesa hasta dos saltos de `X-Forwarded-For` y `X-Forwarded-Proto`. Mantén el acceso al proceso de la API detrás del proxy de confianza y verifica que la cadena de proxies sanee esas cabeceras. El límite controla cuántas entradas se procesan y las listas vacías aceptan cabeceras de cualquier par que alcance la API.

Usa `GET /api/health` como ruta de Health Check en App Service. El endpoint responde sin consultar Azure SQL y permite que la base de datos se pause cuando está inactiva.

---

## CI / CD

`.github/workflows/ci.yml` se ejecuta en `push` y `pull_request` hacia `main` y `develop`, con dos jobs paralelos:

| Job | Herramienta | Comandos |
|-----|-------------|----------|
| `build-backend` | .NET 10 | `dotnet restore` + `dotnet build --configuration Release` |
| `build-frontend` | Node.js LTS | `npm ci` + `npm run build` |

---

## Enlaces de publicación

_Completar cuando se publiquen los entornos:_

- **Frontend (Vercel):** https://___-frontend.vercel.app
- **API publicada:** https://___-api.example.com
- **Documentación OpenAPI (Swagger):** https://___-api.example.com/openapi

---

## Diagramas de arquitectura

Los diagramas **C4 de Contexto y Contenedores** se encuentran en [`docs/c4/`](docs/c4/README.md).
=======
## Estado de los módulos

- **Reportes:** módulo en *stand by*. Su implementación queda pendiente debido a la complejidad que implica definir sus necesidades, diseñar la experiencia y las visualizaciones adecuadas, y al tiempo disponible para desarrollarlo con el nivel de calidad esperado. Se retomará cuando se pueda planificar y diseñar con mayor detalle.

---
=======

