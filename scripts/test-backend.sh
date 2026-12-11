#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
set -a
source .env
set +a
docker compose up -d --wait shard-alpha shard-beta redis
for relay_shard in alpha beta; do
  docker compose exec -T "shard-${relay_shard}" psql -U relay -d postgres <<SQL
SELECT 'CREATE DATABASE relay_test_${relay_shard}' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname='relay_test_${relay_shard}')\gexec
SQL
done
export RELAY_TEST_ALPHA="Host=localhost;Port=55432;Database=relay_test_alpha;Username=relay;Password=${POSTGRES_PASSWORD}"
export RELAY_TEST_BETA="Host=localhost;Port=55433;Database=relay_test_beta;Username=relay;Password=${POSTGRES_PASSWORD}"
export RELAY_TEST_REDIS="localhost:56379,defaultDatabase=1"
dotnet test tests/Relay.Tests.csproj --logger "console;verbosity=normal" "$@"
