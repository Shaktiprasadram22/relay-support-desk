# Verification record

Checked on 11 December 2026. These are observations of this implementation, not production capacity or accessibility certification.

## Automated backend checks

**24 backend tests passed**: 18 integration checks using real PostgreSQL 17/Redis 7.4 as applicable, plus six connection-configuration checks, using .NET SDK 10.0.405. Tests use dedicated `relay_test_alpha`, `relay_test_beta`, and Redis database 1. They do not substitute in-memory databases.

Coverage includes unauthenticated and viewer access, forged tenant headers, cross-tenant reads, bounded input and pagination, scoped cursors, concurrent duplicate creation, changed-payload idempotency conflicts, stale version conflicts, HTTP ETags, cache invalidation, transactional audit/outbox writes, reply versions, expired leases, duplicate delivery, dead letters, durable CSV exports, shared rate limits across two API instances, and matching error trace headers.

Reproduce after copying `.env.example` to `.env`:

```bash
bash scripts/test-backend.sh
```

The repository's GitHub Actions workflow runs this suite with fresh service containers and builds both frontend configurations.

The managed-provider checks cover URL credentials containing escaped punctuation, TLS settings, existing native connection strings, rejection of unsupported options, and automatic migration of a new second database on one PostgreSQL instance.

A subsequent Docker health check caught a parser ambiguity: the native endpoint `redis:6379` was being interpreted as an opaque URI and rejected. URL parsing now requires an explicit `redis://` or `rediss://` prefix, and a regression check covers Docker's `redis` hostname with and without native configuration options. The rebuilt Compose API returned healthy liveness and readiness responses.

A Docker smoke check also ran the API with provider-style PostgreSQL and Redis URLs, using two newly created databases on one local PostgreSQL instance. Readiness returned 200; Northstar returned 48 sample tickets, Orbit returned 24, both reported the expected shard, and Redis was connected. The temporary container and databases were removed afterward. This verifies the deployment configuration locally; it is not a claim that Render has been deployed.

The multi-stage Docker image also built successfully. The API runs as the non-root `app` user (UID 1654), and its readiness endpoint reported both databases and Redis healthy.

A controlled Redis outage also passed: summary reads remained HTTP 200 with `X-RateLimit-Scope: instance-fallback`, readiness changed to 503, and restarting Redis restored readiness 200 and shared limits. Only the Relay Redis container was stopped, then restored.

## Frontend checks

Both API-connected and explicit preview production builds compile. The preview's initial JavaScript and CSS total **405.16 kB raw / 105.87 kB estimated transfer** in Angular's build report. Routes, the browser adapter, and ticket composer are separate lazy chunks. Fonts and data are additional requests; the figure is not a total first-visit download or a Core Web Vitals measurement.

Production critical-CSS inlining is disabled because its generated inline script conflicts with the self-only Content Security Policy. `scripts/check-assets.py` checks the bootstrap output after both CI builds.

The production frontend dependency audit reported zero known vulnerabilities at verification time. A vulnerable transitive .NET cryptography dependency was overridden with the current patched package before the final build.

**13 Playwright browser checks passed**, exercising ticket creation, replies, status changes, persistence across reload, debounced URL search, empty results and recovery, pagination, viewer mode, tenant switching, reset cancellation/confirmation, and responsive routes.

Automated axe checks reported **zero violations** for the sampled WCAG A/AA rules on desktop inbox, ticket composer, desktop conversation, mobile conversation, mobile insights, and mobile Engineering. Dialog Escape returned focus to “New ticket”. Responsive checks covered 320, 390, 768, and 1440 CSS-pixel widths. This does not establish full WCAG compliance; screen-reader testing and a broader browser/device matrix remain future work.

The CLI scripts are function expressions for Playwright's `run-code --filename` command, not `@playwright/test` tests. Run them from the repository root with a browser session already open:

```bash
npm ci
npm ci --prefix frontend
npm --prefix frontend run start:preview -- --port 4205
# In another terminal, after opening your Playwright CLI browser session:
playwright-cli run-code --filename scripts/browser-smoke.js
playwright-cli run-code --filename scripts/browser-accessibility.js
```

Use your installed Playwright CLI executable/session options. The accessibility script loads the repository's `axe-core` package. Local browser logs, screenshots, and downloads are kept under ignored `output/`. The smoke script resets only its own browser's fictional sample data.

For the real API browser flow, start Docker Compose and `npm --prefix frontend start -- --port 4207`, then run `scripts/browser-connected.js` with the same CLI. **All eight connected browser checks passed.** This intentionally creates a fictional ticket in the local demo database. It checks API persistence, exports, diagnostics, throttling, and recovery from an injected failed read.

## Measure instead of inventing numbers

```bash
python3 scripts/benchmark.py --requests 60 --concurrency 4
```

One local Docker run with 60 requests and four clients returned 60 HTTP 200 responses, with p50 **13.68 ms**, p95 **25.12 ms**, 60 cache hits, and zero cache misses after warm-up. This small, warm run is evidence that the measured cache path executes; it is not a service-level promise.

This helper is restricted to localhost, warms the summary cache explicitly, caps the request count and concurrency, and prints observed HTTP statuses, p50/p95 latency, and cache counter deltas. It does not compare against an unoptimized baseline or predict internet latency, multi-tenant capacity, or production service levels. Running it repeatedly in the same minute can intentionally hit the normal API rate limit.

## Published-site verification

Before connecting the backend, the Cloudflare browser preview passed all 13 workflow checks, plus a check for JavaScript/console errors: **14 checks passed, zero runtime console errors**. Direct navigation to a ticket URL returned HTTP 200 with the configured CSP, anti-framing, MIME-sniffing, referrer, and permissions headers. That build was also captured at desktop and mobile widths for visual review.

On 11 December 2026, the Render API deployment became live. Its `/health/ready` returned HTTP 200. Authenticated requests to both Northstar and Orbit reported `.NET 10.0.16`, their expected alpha/beta databases, and connected PostgreSQL/Redis. The initial bounded list responses returned 12 of 48 and 12 of 24 tickets respectively. The API's preflight response allowed the exact Cloudflare frontend origin.

The Cloudflare site was then deployed with its real API configuration. **All eight connected browser checks passed against the hosted frontend and hosted API**, including HTTP 201 creation, exposed trace headers, replies and versioned status changes surviving reload, a durable CSV export, live database/cache diagnostics, real HTTP 429 throttling, and recovery from an injected network failure. The check created one fictional verification ticket in the shared demo. Production and preview builds, CSP bootstrap checks, Wrangler's dry run, and GitHub CI passed. The live frontend's HTML and CSP were checked after deployment propagation.

## Deployment boundary

Cloudflare hosts Angular connected to the Render .NET API, PostgreSQL, Redis, and the in-process outbox worker. Hosted demo changes are shared between visitors. The optional browser preview remains separate; its old IndexedDB data is not uploaded. Both tenant databases share one PostgreSQL instance. Free compute sleeps when idle, and the database expires on 10 January 2027. Continuous uptime, disaster recovery, multi-replica load, and external email delivery are not claimed.
