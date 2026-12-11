# Architecture and interview walkthrough

Relay keeps one deployable API and makes its important boundaries explicit. Business scope stays moderate so the implementation of each technique can be read directly.

```mermaid
flowchart LR
    A[Angular] -->|Bearer token + bounded query| B[ASP.NET Core API]
    B --> C{Verified tenant claim}
    C -->|Northstar| D[(PostgreSQL alpha)]
    C -->|Orbit| E[(PostgreSQL beta)]
    B <--> F[(Redis cache and limits)]
    D --> G[Leased outbox worker]
    E --> G
    G --> H[In-app notifications / CSV exports]
```

The live Cloudflare frontend uses the Render API shown above. The optional `build:preview` configuration has a separate, explicit path: **Angular → browser IndexedDB**. It demonstrates UI behavior and local optimistic updates. It does not simulate API latency, Redis hit rates, server-side access security, or running background workers. Its Engineering page states this boundary.

## Read path

1. Validate the token’s issuer, audience, signature, and lifetime. Obtain tenant and role from verified claims, never a tenant header or request body.
2. Apply a process-level token bucket and endpoint concurrency limit. Authenticated requests also use atomic Redis counters: 300 reads/minute, 60 writes/minute, and a separate 3/minute diagnostic policy.
3. Route the verified tenant to its configured PostgreSQL data source. Npgsql pools connections. EF query filters restrict every tenant entity; child foreign keys include the tenant ID.
4. Validate page size (1–50), page number (1–100), filters, and search length. Sort by creation timestamp and ID. The UI uses numbered pages; the API also exposes keyset cursors. `Count(*)` is still performed to support the total; cursor pagination does not make counting free.
5. Read only the fields required for the inbox. Load a ticket and its replies in a fixed number of queries. Aggregate insights in SQL inside a repeatable-read transaction.

Substring search uses parameterized `ILIKE`, escapes wildcard characters, and has `pg_trgm` GIN indexes. PostgreSQL can still choose a sequential scan for this small fixture; inspect the query plan before claiming an index improved a particular query.

## Cache consistency

The summary key contains the tenant and a revision read from PostgreSQL. Every ticket write increments that revision in the same transaction. After a committed write, readers use a different cache key. A slow old reader can fill an old-generation key without poisoning the current generation. Keys expire in 40–49 seconds to bound obsolete generations.

Redis is shared across replicas. The 64 striped semaphore locks prevent duplicate cache fills **within one process**, not across every replica. TTL jitter reduces coordinated expirations. There is no claim of a global single-flight guarantee. Redis cache failures open a ten-second circuit and use the authoritative database.

If Redis is unavailable, distributed rate limits degrade to the process-local token bucket and concurrency limiter. `X-RateLimit-Scope: instance-fallback` exposes the change, and readiness becomes unhealthy. This favors availability for a demo; sensitive production systems may choose to fail closed instead.

## Write path

Ticket creation validates the payload and an idempotency key, then acquires a tenant-scoped PostgreSQL advisory transaction lock. That serializes tenant creation retries and makes the demo quota check atomic. It is a conscious throughput tradeoff; a larger system would narrow this locking and redesign quota admission.

The transaction inserts the ticket, audit entry, outbox event, original idempotent response, and revision update. A retry with the same key and payload returns the original response. Different content with the same key returns `409`. Idempotency records are currently retained; define a retention horizon before operating the service long-term.

Editing requires the current `If-Match` value. EF’s concurrency token makes the version part of the SQL update predicate. Stale edits return `412`; the UI retains the draft and offers a reload. The reload replaces the properties draft with the current server values while leaving an unsent reply intact. Replies increment the ticket version too. Idempotency currently covers ticket creation, not reply submission or export creation; those actions have bounded quotas and UI duplicate-submit protection, not exactly-once semantics.

## Background work

Outbox records persist with the business write. A worker claims one eligible event using `FOR UPDATE SKIP LOCKED`, assigns a lease token, and commits the claim. Other workers can claim different rows. A crashed worker’s lease expires after 30 seconds.

Delivery locks the row and verifies the lease token. The effect and completion state commit in one database transaction. Notification IDs equal event IDs, so replay cannot create a second delivery. Exports store a bounded CSV result in the database. A separate external mail provider is intentionally absent.

Failures retry with exponential delay and jitter; the fifth failed attempt enters `failed`, the dead-letter state. Logs and diagnostics expose failures. Retrying dead letters is an operator task; there is no public endpoint that blindly replays them. During a free Render instance’s sleep, the worker is also asleep. Work persists and resumes when the process returns, but deadlines and delivery latency are not guaranteed on sleeping infrastructure.

## Sharding limits

Docker runs two separate PostgreSQL containers and volumes. The mapping is explicit and stable: Northstar → alpha, Orbit → beta. The app enforces tenant filters even if several tenants later share a database. There is no cross-tenant dashboard or cross-shard transaction. Moving a tenant between shards requires a migration procedure; changing the map alone does not move data.

The free Render deployment uses two databases on one PostgreSQL instance. It demonstrates routing and isolation, but does not provide independent physical scalability or failure isolation between shards.

## Suggested demonstration

1. Open the inbox, filter a queue, navigate pages, and show the URL and bounded network response.
2. Open a ticket in two tabs. Save one version, then attempt to save the stale version in the other tab.
3. Replay a create request with the same idempotency key, then change the payload and observe `409`.
4. Switch the verified tenant and show that the original ticket is `404`. A forged tenant header has no effect.
5. Read summary twice, inspect cache counters, create a ticket, and observe an immediately updated total.
6. Use Engineering’s rate-limit probe to observe `200 → 200 → 200 → 429` in a fresh policy window.
7. Show the outbox tests: atomic commits, expired-lease recovery, idempotent delivery, and poison-message dead letters.
8. Stop only the local Relay Redis container, verify database-backed reads and degraded readiness, then restart it. Explain the fallback’s limits.

The hosted API supports the request-level demonstrations. Run worker failure tests and controlled Redis outages locally; do not interrupt shared hosted infrastructure for an interview demonstration. The optional browser preview does not reproduce these backend behaviors.
