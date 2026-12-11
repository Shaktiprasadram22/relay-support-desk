#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
set -a
source .env
set +a
export ConnectionStrings__alpha="Host=localhost;Port=55432;Database=relay_alpha;Username=relay;Password=${POSTGRES_PASSWORD};Maximum Pool Size=20"
export ConnectionStrings__beta="Host=localhost;Port=55433;Database=relay_beta;Username=relay;Password=${POSTGRES_PASSWORD};Maximum Pool Size=20"
export ConnectionStrings__redis="localhost:56379"
export Auth__SigningKey="$AUTH_SIGNING_KEY"
export Database__Initialize=true Demo__Enabled=true Demo__Seed=true
export ASPNETCORE_URLS=http://127.0.0.1:5080
dotnet run --project backend/Relay.Api.csproj --no-launch-profile
