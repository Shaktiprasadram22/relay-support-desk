# Relay

**Support, with context.** A multi-company support desk built with Angular 22 and ASP.NET Core 10. A focused inbox, readable conversations, and system-design techniques you can actually inspect and test.

**[Open the live demo](https://relay-support-desk.shaktiram.workers.dev)** · [Architecture](docs/architecture.md) · [Verification](docs/verification.md)

The hosted application connects **Angular on Cloudflare to the .NET API on Render**, with PostgreSQL, Redis, and a durable outbox worker. Sample workspaces are shared, so use fictional data only. The free API sleeps when idle; opening the app can take about a minute. The free database expires on **10 January 2027** unless migrated or upgraded. See [hosting details](docs/deployment.md).

![Relay support inbox](docs/images/inbox.webp)

[Conversation view](docs/images/conversation.webp) · [Team insights](docs/images/insights.webp) · [Mobile inbox](docs/images/mobile.webp)

## Explore the product

- Search, filter, and paginate a shared inbox. Filters survive navigation in the URL.
- Create tickets, assign teammates, set priorities, change status, and record replies or internal notes.
- Switch between Northstar and Orbit Studio, two fictional organizations.
- Inspect workspace activity, workload, category breakdowns, and seven-day ticket volume.
- Export a workspace to CSV. In the real API this is a durable background job.
- Open **Engineering** to explore the architecture, try read-only access, and inspect runtime diagnostics when connected to the backend.

## Start locally

Prerequisites: Node.js **24.15+**, npm, Docker with Compose. The .NET **10 SDK** is needed only for running the API without Docker, migrations, or integration tests.

```bash
cp .env.example .env
docker compose up --build -d
npm ci --prefix frontend
npm --prefix frontend start
```

Open `http://localhost:4200`. Angular proxies `/api` to the real backend at `http://127.0.0.1:5080`. The first container build downloads the .NET images. PostgreSQL and Redis data use Docker volumes.

To explore just the frontend:

```bash
npm ci --prefix frontend
npm --prefix frontend run start:preview
```

The preview and connected builds use separate adapters. `npm run build` targets the hosted API through `environment.production.ts`; the development server uses the local proxy. `npm run build:preview` explicitly selects the browser adapter. No automatic fallback silently replaces a failed backend with demo data.

## Techniques, with a place to read each one

| Technique | Implementation | What it demonstrates |
| --- | --- | --- |
| Numbered pagination | [pagination.ts](frontend/src/app/pagination.ts), [Pagination.cs](backend/Pagination.cs) | Bounded pages, stable sort, database-side limiting |
| Keyset pagination | [Pagination.cs](backend/Pagination.cs) | A filter- and tenant-scoped cursor over `(CreatedAt, Id)` |
| Search optimization | [search.ts](frontend/src/app/search.ts), [migrations](backend/Migrations) | Debouncing, cancelled HTTP subscriptions, PostgreSQL trigram indexes |
| Route/code splitting | [app.routes.ts](frontend/src/app/app.routes.ts), [app.ts](frontend/src/app/app.ts) | Lazy feature routes and a deferred ticket composer |
| Rendering efficiency | [tickets.ts](frontend/src/app/tickets.ts) | Signals, tracked rows, bounded DOM size, complete loading/error states |
| Tenant isolation and sharding | [Sharding.cs](backend/Sharding.cs), [AppDbContext.cs](backend/AppDbContext.cs) | Signed tenant claims, two databases, query filters, composite foreign keys |
| Efficient reads | [Tickets.cs](backend/Tickets.cs) | No-tracking queries, DTO projection, SQL aggregates, pooled connections |
| Cache-aside and invalidation | [Caching.cs](backend/Caching.cs) | Redis TTLs, transactional revision keys, bounded process-local stampede locks |
| Graceful degradation | [Caching.cs](backend/Caching.cs) | A ten-second cache circuit breaker and database fallback |
| Distributed rate limiting | [RateLimiting.cs](backend/RateLimiting.cs) | Atomic Redis Lua counters shared across API replicas |
| Backpressure | [RateLimiting.cs](backend/RateLimiting.cs) | A per-instance concurrency limit and a fallback token bucket |
| Safe creation retries | [Idempotency.cs](backend/Idempotency.cs) | Payload-bound keys and atomic response replay |
| Optimistic concurrency | [Tickets.cs](backend/Tickets.cs) | `ETag`, required `If-Match`, and `412` conflict recovery |
| Transactional outbox | [Jobs.cs](backend/Jobs.cs) | The write and event commit together; workers use leases and `SKIP LOCKED` |
| Recoverable background work | [Jobs.cs](backend/Jobs.cs) | Expired-lease recovery, bounded retries, dead-letter state, idempotent delivery |
| Auditing | [AppDbContext.cs](backend/AppDbContext.cs) | Actor and event history committed with ticket changes |
| Observability | [Observability.cs](backend/Observability.cs), [Program.cs](backend/Program.cs) | Structured logs, trace IDs, timing, counters, health probes |
| Security boundaries | [Authentication.cs](backend/Authentication.cs), [_headers](frontend/public/_headers) | Verified tokens, server-enforced roles, CSP, validation, safe CSV escaping |
| Managed-provider configuration | [Connections.cs](backend/Connections.cs), [render.yaml](render.yaml) | Secret references, escaped connection URLs, TLS, and database overrides |

## Simple structure

```text
frontend/src/app/    # One main Angular file per screen or reusable technique
backend/            # One main C# file per backend technique
backend/Migrations/ # Generated EF schema history and search indexes
tests/              # Integration tests against real PostgreSQL and Redis
scripts/            # Local run, browser verification, and measurement helpers
docs/               # Architecture, deployment, and verification notes
docker-compose.yml  # API + two PostgreSQL shards + Redis
render.yaml         # Free Render demo stack; PostgreSQL expires after 30 days
wrangler.jsonc      # Cloudflare Angular frontend
```

Small Angular components use inline templates. Shared design tokens and layout rules live in [styles.css](frontend/src/styles.css). Framework configuration and database migrations remain in their normal locations.

## Verify the behavior

```bash
# Requires .NET 10. Uses dedicated relay_test_* databases and Redis database 1.
bash scripts/test-backend.sh

# Both adapters must compile.
npm --prefix frontend run build
npm --prefix frontend run build:preview
```

The tests cover authentication, role restrictions, tenant isolation, validation, cursor stability, concurrent idempotency, stale writes, ETag revalidation, cache invalidation, transactional audit/outbox records, message versioning, lease recovery, dead letters, exports, shared rate limits, and trace headers. They do not replace PostgreSQL or Redis with mocks.

Browser workflows are reproducible through the Playwright CLI with [browser-smoke.js](scripts/browser-smoke.js) and [browser-accessibility.js](scripts/browser-accessibility.js). See [verification notes](docs/verification.md) for the actual checks, measured results, and remaining limitations. GitHub Actions builds both frontend configurations and runs the backend integration suite.

## Deployment and tradeoffs

See [deployment.md](docs/deployment.md) for the Cloudflare frontend and Render backend. **Free services only** is the hosting constraint. The hosted shards are two databases on one PostgreSQL instance; Docker uses two separate instances. No paid compute or database plan is selected by this repository.

See [architecture.md](docs/architecture.md) for request flows, consistency boundaries, failure behavior, and a suggested interview walkthrough.

The sample identities are deliberately public demo identities, not production SSO. There is no outbound email. Shard rebalancing, cross-shard transactions, high availability, and multi-region failover are extensions, not claimed features. The demo caps each tenant at 1,000 tickets and each conversation at 200 replies.
