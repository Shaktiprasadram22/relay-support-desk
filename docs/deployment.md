# Hosting

## Current deployment: free Cloudflare frontend

Live preview: **https://relay-support-desk.shaktiram.workers.dev**

The owner selected a public repository and free hosting, and explicitly approved hosting the frontend now while preparing the backend for Render later.

```bash
npm ci
npm ci --prefix frontend
npm run deploy:preview
```

`wrangler.jsonc` serves the optimized Angular assets with SPA fallback, security headers, and Cloudflare observability configuration. It creates no paid container, database, cache, or queue. Production headers include a Content Security Policy that currently permits connections only to the same origin.

The preview includes fictional data and writes only to the visitor’s browser. Clearing site storage removes those changes. Its reset action has a confirmation dialog. No real customer information should be entered in this public demonstration.

## Prepared deployment: .NET on Render

The Render Blueprint describes this **free demonstration stack in Singapore**. Planning it does not create its resources; applying the reviewed plan does.

| Resource | Plan | Behavior |
| --- | --- | --- |
| `relay-support-api` | Free Docker web service | Runs ASP.NET Core and the outbox worker; sleeps when idle |
| `relay-support-data` | Free PostgreSQL 17 instance | Contains `relay_alpha` and `relay_beta`; expires after 30 days |
| `relay-support-cache` | Free Redis-compatible Key Value | Cache/rate-limit state is lost on restart; business data stays in PostgreSQL |

Render generates the JWT signing secret and connects database/cache environment variables through Blueprint references. No secret values need to be copied into source code or chat. Both datastores have external IP access disabled; the API reaches them through Render's private network. The local `.env.example` values are deliberately public, development-only placeholders and must not be reused for hosting.

[Connections.cs](../backend/Connections.cs) accepts Render's PostgreSQL/Redis URLs as well as the native strings used locally. It preserves escaped credentials, retains explicit TLS settings, and rejects unknown URL options. PostgreSQL URLs default to TLS `Require`. `ShardDatabases__beta=relay_beta` selects the second database on the same instance. With initialization enabled, EF migrations create that database when it does not exist and the supplied role has `CREATEDB` permission. This path is covered by an integration test against a real PostgreSQL instance.

This deployment demonstrates two independently addressed databases **on one PostgreSQL instance**. It does not provide physical scaling or failure isolation between the shards. Docker Compose continues to demonstrate two separate PostgreSQL instances. Render supports [additional databases within one instance](https://render.com/docs/postgresql-creating-connecting#adding-multiple-databases-to-a-single-instance).

The Render build context is the repository root, Dockerfile is `backend/Dockerfile`, and the API listens on port 8080. `/health/ready` checks both shards and Redis. Startup migrations and sample seeding are explicitly enabled by the blueprint. On an established production service, run migrations separately with suitable database permissions.

Render’s free web services sleep after idle periods; the first request can take around a minute. The background worker sleeps with the web service. **The free PostgreSQL instance expires after 30 days.** Export/migrate both databases to another provider before expiry if the demo must remain available. The Blueprint never automatically upgrades a resource to a paid plan. Account bandwidth/build allowances still apply; selecting free compute alone is not a universal billing cap. [Render free-service documentation](https://render.com/docs/free)

The Blueprint uses manual deploys and is planned with automatic Blueprint syncing disabled. Review its exact resource plan before applying it. Future code pushes do not automatically redeploy the Render API; trigger a deploy only after CI succeeds. Existing services in the workspace are not adopted by this Blueprint.

Cloudflare’s native container hosting requires a paid Workers plan, so it is deliberately outside this free-only deployment. [Cloudflare Containers pricing](https://developers.cloudflare.com/containers/platform/pricing/)

## Connect the frontend after the API is available

1. Verify the API’s `/health/ready` returns 200 and run the integration smoke checks against the hosted instance.
2. Set `apiOrigin` in `frontend/src/environments/environment.ts` to the exact HTTPS Render origin, without a trailing slash. Keep `preview: false`. The preview environment remains separate.
3. Add that exact origin to `connect-src` in `frontend/public/_headers`. Keep the other CSP restrictions.
4. Set the API’s `Cors__Origins__0` to the exact HTTPS Cloudflare origin. No wildcard CORS or cookie sharing is required; the app uses short-lived bearer tokens held in memory.
5. Run `npm --prefix frontend run build`, then `npx wrangler deploy`. Do **not** run `deploy:preview`, which intentionally builds the IndexedDB adapter.
6. Verify a deep link, create/reply/status flow, tenant switch, exports, readiness, and the Engineering diagnostics against the actual API.

Demo login intentionally allows visitors to choose fictional sample accounts. Replace it with an OIDC identity provider and real membership authorization before storing real organizational data. The backend is a runnable portfolio system, not a claim of production certification.

## Rollback and local cleanup

Cloudflare versions can roll back the frontend assets. They do not roll back PostgreSQL data or browser IndexedDB. Back up persistent databases before schema changes. `docker compose stop` pauses only Relay containers and preserves their volumes. `docker compose down` removes Relay containers and its network while retaining data volumes; avoid `-v` unless you intend to delete the local demo databases.
