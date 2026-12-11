FROM mcr.microsoft.com/dotnet/sdk:10.0.405 AS build
WORKDIR /src
COPY backend/Relay.Api.csproj backend/
RUN dotnet restore backend/Relay.Api.csproj
COPY backend/ backend/
COPY frontend/public/sample-data.json frontend/public/sample-data.json
RUN dotnet publish backend/Relay.Api.csproj -c Release --no-restore -o /app/publish /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0.16
WORKDIR /app
COPY --from=build /app/publish .
ENV ASPNETCORE_HTTP_PORTS=8080
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "Relay.Api.dll"]
