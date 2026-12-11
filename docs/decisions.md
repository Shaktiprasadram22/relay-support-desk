# Relay: implementation decisions

Relay is a portfolio support desk for small customer-support teams. The core task is triaging a queue, assigning a ticket, and replying with enough context to resolve it.

## Visual direction

Product/workspace mode, with a restrained editorial influence. Warm neutral surfaces, a deep green accent, compact rows, strong typography, and useful whitespace make a busy queue feel legible. The inbox owns the screen; decoration does not. IBM Plex Sans provides readable UI text and IBM Plex Mono distinguishes ticket identifiers. All fonts are self-hosted. Motion is limited to brief state changes and respects reduced-motion preferences.

Navigation: Inbox, Insights, Activity, Engineering. Ticket detail is a dedicated route with a conversation and properties. One clearly labelled create-ticket action. Mobile uses the same information hierarchy with a compact navigation and stacked ticket rows.

## Hosting boundary agreed with the owner

- Public repository: `Shaktiprasadram22/relay-support-desk`.
- Free services only.
- Deploy the Angular frontend preview to Cloudflare Workers Static Assets now.
- Build and validate the real .NET API locally, and prepare deployment to Render. Render access is now connected; the free API/database/cache Blueprint awaits review and application. Its PostgreSQL instance has a 30-day lifetime.
- The hosted frontend explicitly labels its sample data and browser-local storage. It does not pretend to call a live .NET API or display invented backend measurements.

## Architecture

An Angular standalone application and one ASP.NET Core modular monolith. PostgreSQL holds two tenant shards; Redis provides a shared cache and atomic rate-limit counters. Keep one source file per main technique and avoid boilerplate layers. The live frontend preview uses a separate browser adapter with the same contracts; the normal production build uses HTTP.

System-design demonstrations: tenant isolation, shard routing, indexed keyset and offset pagination, query projection, request cancellation, cache stampede protection, cache versioning, per-user rate limits, concurrency limiting, idempotency, ETags/optimistic concurrency, transactional outbox, leased job processing with retries/dead letters, audit history, structured logs, health checks, metrics, and asynchronous exports.

Scope: fictional demo organizations and accounts, no real outbound email, no payments. Authentication is explicitly demo access (short-lived signed tokens); production identity requires an OIDC integration. Database migrations, Docker Compose, tests, CI, load scripts, and an architectural walkthrough accompany the app. True shard rebalancing, multi-region failover, and production SSO are documented extensions.
