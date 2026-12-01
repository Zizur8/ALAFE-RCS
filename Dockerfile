FROM node:22-alpine AS frontend
WORKDIR /src/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./
ENV VITE_API_BASE_URL=""
RUN npm run build

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS backend
WORKDIR /src

COPY backend/Alafe.Api.csproj backend/
RUN dotnet restore backend/Alafe.Api.csproj

COPY backend/ backend/
RUN dotnet publish backend/Alafe.Api.csproj -c Release --no-restore -o /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app

COPY --from=backend /app/publish/ ./
COPY --from=frontend /src/frontend/dist/ ./wwwroot/

ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
ENTRYPOINT ["dotnet", "Alafe.Api.dll"]
