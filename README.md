# ALAFE — Plataforma SaaS Multi-Tenant de Gestión y Agenda para Albercas y Salones de Eventos

![.NET 10](https://img.shields.io/badge/.NET-10-512BD4?logo=dotnet&logoColor=white)
![React + TypeScript](https://img.shields.io/badge/React-TypeScript-3178C6?logo=react&logoColor=white)
![SQL Server 2022](https://img.shields.io/badge/SQL_Server-2022-CC2927)
![Docker](https://img.shields.io/badge/Docker-contenedores-2496ED?logo=docker&logoColor=white)
![Railway](https://img.shields.io/badge/Railway-despliegue-0B0D0E?logo=railway)

## Índice rápido

- [Problema y solución](#problema-y-solución)
- [Despliegue en producción](#despliegue-en-producción)
- [Arquitectura del sistema — Modelo C4](#arquitectura-del-sistema--modelo-c4)
- [Patrones arquitectónicos y de diseño](#patrones-arquitectónicos-y-de-diseño)
- [Pipeline CI/CD y estructura del repositorio](#pipeline-cicd-y-estructura-del-repositorio)
- [Ejecución local e inicialización de la base de datos](#ejecución-local-e-inicialización-de-la-base-de-datos)
- [Estado de los módulos](#estado-de-los-módulos)

## Problema y solución

La gestión de albercas y salones mediante libretas y WhatsApp dificulta coordinar reservas, evitar traslapes, controlar anticipos y dar seguimiento al trabajo familiar u operativo. ALAFE centraliza el calendario por agenda y registra eventos y movimientos financieros. Separa los datos de cada negocio mediante `PropietarioId` y permite colaborar con roles, permisos y acceso por agenda.

## Despliegue en producción

| Recurso en Railway | Enlace |
| :--- | :--- |
| Aplicación web (SPA y API) | [Abrir ALAFE](https://alafe-rcs-production.up.railway.app) |
| Registro de propietario | [Crear una cuenta](https://alafe-rcs-production.up.railway.app/registro) |
| Healthcheck de la API | [Consultar estado](https://alafe-rcs-production.up.railway.app/api/health) |

El [Dockerfile](Dockerfile) construye una imagen Todo-en-1: ASP.NET Core .NET 10 sirve la SPA compilada desde `wwwroot/` y la API bajo el mismo origen. SQL Server 2022 se ejecuta como servicio separado, conectado por red privada; su imagen se define en [Dockerfile.sqlserver](Dockerfile.sqlserver). El healthcheck no consulta la base de datos.

## Arquitectura del sistema — Modelo C4

> **Ubicación del Modelo C4:** la documentación y los cuatro diagramas se encuentran en [`docs/c4/`](docs/c4/). La guía completa es [`docs/c4/ARQUITECTURA_C4.md`](docs/c4/ARQUITECTURA_C4.md).

| Nivel | Diagrama | Qué responde | Ubicación en el repositorio |
| :--- | :--- | :--- | :--- |
| **Nivel 1** | Context Diagram | Actores `Propietario` y `Colaborador` e interacciones de ALAFE con su entorno. | [docs/c4/01-context.svg](docs/c4/01-context.svg) |
| **Nivel 2** | Container Diagram | React SPA, .NET 10 Web API, SQL Server 2022 y conexión privada. | [docs/c4/02-container.svg](docs/c4/02-container.svg) |
| **Nivel 3** | Component Diagram | Organización de la API: middlewares, controllers, services y `AlafeDbContext`. | [docs/c4/03-component.svg](docs/c4/03-component.svg) |
| **Nivel 4** | Code Diagram | Clases, interfaces, métodos y entidades del flujo de eventos y movimientos. | [docs/c4/04-code.svg](docs/c4/04-code.svg) |

### Vista previa: nivel 1 — Contexto

![Modelo C4 nivel 1: contexto de ALAFE](docs/c4/01-context.svg)

### Vista previa: nivel 2 — Contenedores

![Modelo C4 nivel 2: contenedores de ALAFE](docs/c4/02-container.svg)

## Patrones arquitectónicos y de diseño

- **Arquitectura en capas:** controllers, servicios y acceso a datos mediante EF Core y `AlafeDbContext`.
- **Multi-tenancy:** filtrado por `PropietarioId` y claves foráneas compuestas para relaciones entre entidades del mismo propietario.
- **RBAC granular:** roles y permisos, complementados con acceso a agendas asignadas.
- **Inyección de dependencias:** servicios e interfaces registrados en el contenedor de ASP.NET Core.
- **DTOs:** contratos separados para solicitudes y respuestas de la API.
- **Manejo centralizado de errores:** `ExceptionMiddleware` procesa excepciones y devuelve respuestas JSON.
- **Autenticación:** JWT Bearer para acceso y refresh token en cookie `HttpOnly`.

## Pipeline CI/CD y estructura del repositorio

El workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) se ejecuta en `push` y `pull_request` hacia `develop` y `main`. Ejecuta dos trabajos paralelos: restauración y compilación Release del backend con .NET 10, e instalación con `npm ci` y compilación del frontend. Railway aloja el despliegue; el workflow del repositorio no contiene un paso de despliegue ni permite verificar la configuración de despliegue automático en Railway.

```text
.
├── .github/workflows/ci.yml     # Compilación de backend y frontend
├── backend/                     # API, dominio, servicios y acceso a datos
│   ├── Controllers/
│   ├── DTOs/
│   ├── Data/Scripts/            # Inicialización SQL
│   ├── Middlewares/
│   ├── Models/
│   └── Services/
├── frontend/                    # React, TypeScript y Vite
├── docs/c4/                     # Guía y diagramas del Modelo C4
├── Dockerfile                   # SPA + API
├── Dockerfile.sqlserver         # SQL Server 2022
└── README.md
```

## Ejecución local e inicialización de la base de datos

**Requisitos:** SDK .NET 10, Node.js LTS y npm, SQL Server y un cliente SQL que admita separadores `GO`, como `sqlcmd` o SQL Server Management Studio.

### 1. Preparar la base de datos

Crea una base de datos vacía en SQL Server y selecciona esa base en el cliente. Ejecuta, desde [`backend/Data/Scripts/`](backend/Data/Scripts/), los nueve archivos siguientes en este orden, deteniéndote si alguno falla:

1. [`001_Core_Auth_MultiTenant_And_Seed.sql`](backend/Data/Scripts/001_Core_Auth_MultiTenant_And_Seed.sql)
2. [`002_Clientes_Y_Etiquetas.sql`](backend/Data/Scripts/002_Clientes_Y_Etiquetas.sql)
3. [`003_Configuracion_Global_Y_Agenda.sql`](backend/Data/Scripts/003_Configuracion_Global_Y_Agenda.sql)
4. [`003b_Agenda_Horarios_Y_NotaGeneral.sql`](backend/Data/Scripts/003b_Agenda_Horarios_Y_NotaGeneral.sql)
5. [`004_Eventos.sql`](backend/Data/Scripts/004_Eventos.sql)
6. [`004b_Eventos_FinEfectivo.sql`](backend/Data/Scripts/004b_Eventos_FinEfectivo.sql)
7. [`005_Movimientos.sql`](backend/Data/Scripts/005_Movimientos.sql)
8. [`006_Eventos_Cliente_Opcional.sql`](backend/Data/Scripts/006_Eventos_Cliente_Opcional.sql)
9. [`007_Configuracion_TipoCambio_Usd.sql`](backend/Data/Scripts/007_Configuracion_TipoCambio_Usd.sql)

### 2. Configurar y ejecutar el backend

Copia `backend/appsettings.Example.json` como `backend/appsettings.Development.json` y configura `ConnectionStrings:DefaultConnection` con la base creada y `Jwt:Key` con una clave aleatoria de al menos 32 bytes UTF-8. No subas secretos al repositorio; también puedes usar `dotnet user-secrets`. En desarrollo se permite `http://localhost:5173` por CORS.

```bash
cd backend
dotnet restore
dotnet run --launch-profile http
```

La API escucha en `http://localhost:5000`. Para verificar la compilación, ejecuta `dotnet build --configuration Release` desde `backend/`.

### 3. Ejecutar el frontend

En otra terminal:

```bash
cd frontend
cp .env.example .env
npm ci
npm run dev
```

Abre `http://localhost:5173`. Si necesitas una URL de API distinta, configura `VITE_API_BASE_URL` en `frontend/.env`. Para verificar la compilación, ejecuta `npm run build` desde `frontend/`.

## Estado de los módulos

**Reportes** permanece pendiente de diseño e implementación; se retomará cuando se definan sus necesidades y visualizaciones.
