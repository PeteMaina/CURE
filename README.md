# CURE

CURE is The World Class CRM: a customer relationship and revenue intelligence platform.

## Structure

- `frontend/`: React, JavaScript, React Router, Material UI, TanStack Query, webpack.
- `backend/CURE.Api/`: ASP.NET Core HTTP host.
- `backend/CURE.Application/`: application contracts and use cases.
- `backend/CURE.Domain/`: domain rules and value objects.
- `backend/CURE.Infrastructure/`: PostgreSQL data access and infrastructure adapters.
- `backend/CURE.Worker/`: background-process host.
- `tests/`: domain and integration test projects.
- Database schema and data evolution scripts live in the independent `CURE.Evolution` Git repository. The backend never applies migrations; developers apply database changes separately before running backend code that depends on them.

## Prerequisites

- Node.js 18 or newer and npm
- .NET SDK 10
- PostgreSQL 16 or newer for a Docker-free local run
- Docker Desktop with Compose for the containerized database option

## Run The Full Development Stack

### Local backend without Docker

PostgreSQL must be running, `cure_db` must exist, and its schema scripts must already be applied. Configure local settings once using the API project's user-secrets store:

```powershell
dotnet user-secrets set "Database:ConnectionString" "Host=localhost;Port=5432;Database=cure_db;Username=<runtime-user>;Password=<runtime-password>" --project .\CURE.Api\CURE.Api.csproj
dotnet user-secrets set "Authentication:SigningKey" "<random-local-development-key>" --project .\CURE.Api\CURE.Api.csproj
```

Then open a terminal in `backend` and run the API and Worker together:

```powershell
dotnet run
```

The backend root project builds and starts both services; press Ctrl+C to stop them. It does not start PostgreSQL, create `cure_db`, apply migrations, seed data, or provision roles. Use a restricted runtime database role, not the database owner or superuser. The current backend code does not connect to Redis.

### Docker database option

From the repository root, start PostgreSQL and Redis:

```powershell
docker compose up -d postgres redis
```

Apply the ordered SQL folders from the independent `CURE.Evolution` repository with your PostgreSQL client. From the `backend` directory, start the API and Worker together with:

```powershell
dotnet run
```

The backend root project builds both services and stops them together on Ctrl+C. It does not create the database or apply migrations.

In a fourth terminal, start the frontend:

```powershell
cd frontend
npm install
npm start
```

Open `http://localhost:3000`. The frontend proxies `/api` to `http://localhost:5181` by default. Override it with:

```powershell
$env:CURE_API_PROXY = "http://localhost:5000"
npm start
```

The development API uses the seeded tenant and administrator context. The development password is `cure-development-only`; override it with `Authentication__DevelopmentPassword` or `CURE_DEV_PASSWORD` through your local environment. Never use development credentials outside local development.

The API uses the restricted `Database:ConnectionString`; it never creates schema objects, runs migrations, or manages roles. It expects the database to already match the backend code. The current Worker heartbeat does not connect to the database. Provision the restricted runtime role and its grants separately; the SQL evolution history does not create database roles.

The API requires `Authentication__Authority`, `Authentication__Audience`, and `Database__ConnectionString` for a non-superuser, non-owner runtime role. The Worker does not currently require a database connection. The deployment migration job separately receives `CURE_MIGRATION_CONNECTION_STRING`, `CURE_RUNTIME_ROLE_NAME`, and (when role provisioning is part of deployment) `CURE_RUNTIME_ROLE_PASSWORD`; keep these credentials out of API and worker configuration. Run the migration job before deploying backend code that depends on a new schema. Configure the OIDC provider to issue CURE tokens with UUID `tenant_id` and `user_id` claims plus an approved `role` claim. No signing-key, issuer, or audience fallback is enabled in Production. Frontend public OIDC settings are `CURE_OIDC_AUTHORITY`, `CURE_OIDC_CLIENT_ID`, and optionally `CURE_OIDC_SCOPE`; use Authorization Code with PKCE and configure the registered callback as `/auth/callback`.

Stop dependencies with:

```powershell
docker compose down
```

Add `-v` only when you intentionally want to delete local PostgreSQL and Redis data.

## Frontend Commands

```powershell
cd frontend
npm install
npm start
npm run build
```

`Api:Version` in [backend/CURE.Api/appsettings.json](backend/CURE.Api/appsettings.json) is the single API version source. Backend controller routes and the frontend's default API base path derive from it. Set `CURE_API_BASE_URL` only when the API is hosted at a different base URL.

## Backend Commands

```powershell
dotnet restore CURE.sln
dotnet build CURE.sln
dotnet test CURE.sln
```

Useful endpoints during development:

- `GET /` API process check
- `GET /health/live` process liveness
- `GET /health/ready` readiness endpoint
- `/swagger` OpenAPI UI in Development
- `POST /api/v{version}/auth/development-token` development JWT issuance
- `GET /api/v{version}/customers` tenant-scoped customer collection

## Current Phase 2 Scope

Implemented vertical slice:

- Runnable API and worker hosts.
- JWT validation and development authentication path.
- Tenant request context and PostgreSQL RLS policies.
- Customer list/search/pagination, create, detail, duplicate checks, optimistic concurrency, and audit persistence.
- Frontend loading, empty, error, retry, form validation, and session UI.

The Phase 2 resource routes now cover organizations, contacts, leads, opportunities, activities, cases, saved views, and customers with tenant-scoped list/get/create/update/delete operations, pagination, search, forms, optimistic-concurrency headers, duplicate checks where defined, and audit events committed in the same transaction as each mutation.

The API now supports provider-neutral OIDC validation in production and the frontend uses Authorization Code with PKCE when public OIDC settings are configured. A real identity-provider configuration and end-to-end sign-in test are still required before deployment. MFA enforcement, session revocation/device management, granular RBAC/ABAC policy matrices, and domain-specific lifecycle policies such as lead conversion, opportunity stage transition validation, case SLA enforcement, and saved-view permission sharing remain hardening work before production release.

## Development Status

Still in Development.

- Contact: devpetermaina@gmail.com
- Visit: https://mainapeter.netlify.app

