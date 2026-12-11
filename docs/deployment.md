# Hosting

## Live deployment: Cloudflare frontend and Render API

App: **https://relay-support-desk.shaktiram.workers.dev**

API readiness: **https://relay-support-api-7p2a.onrender.com/health/ready**

The Angular production build calls the hosted ASP.NET Core API. The API stores fictional workspace data in PostgreSQL and uses Redis for caching and distributed limits. This is a shared public demo; do not enter real customer information.

```bash
npm ci
npm ci --prefix frontend
npm run deploy
```

`wrangler.jsonc` serves the optimized Angular assets with SPA fallback, security headers, and Cloudflare observability configuration. It creates no paid container, database, cache, or queue. Production headers include a Content Security Policy permitting connections only to the same origin and the exact Render API origin.

The separate `build:preview` and `start:preview` commands still provide a browser-only version using IndexedDB. Its data is not uploaded when switching to the connected build. `deploy:preview` explicitly replaces the public app with that browser preview; use `deploy` for normal releases.

## Render resources

The approved Render Blueprint created this **free demonstration stack in Singapore** on 11 December 2026. Render added the `-7p2a` suffix to the resource names. [Manage the API](https://dashboard.render.com/web/srv-dce3dmu7bikc73fl8170).

| Resource | Plan | Behavior |
| --- | --- | --- |
| `relay-support-api-7p2a` | Free Docker web service | Runs ASP.NET Core and the outbox worker; sleeps when idle |
| `relay-support-data-7p2a` | Free PostgreSQL 17 instance | Contains `relay_alpha` and `relay_beta`; expires after 30 days |
| `relay-support-cache-7p2a` | Free Redis-compatible Key Value | Cache/rate-limit state is lost on restart; business data stays in PostgreSQL |

Render generates the JWT signing secret and connects database/cache environment variables through Blueprint references. No secret values need to be copied into source code or chat. Both datastores have external IP access disabled; the API reaches them through Render's private network. The local `.env.example` values are deliberately public, development-only placeholders and must not be reused for hosting.

[Connections.cs](../backend/Connections.cs) accepts Render's PostgreSQL/Redis URLs as well as the native strings used locally. It preserves escaped credentials, retains explicit TLS settings, and rejects unknown URL options. PostgreSQL URLs default to TLS `Require`. `ShardDatabases__beta=relay_beta` selects the second database on the same instance. With initialization enabled, EF migrations create that database when it does not exist and the supplied role has `CREATEDB` permission. This path is covered by an integration test against a real PostgreSQL instance.

This deployment demonstrates two independently addressed databases **on one PostgreSQL instance**. It does not provide physical scaling or failure isolation between the shards. Docker Compose continues to demonstrate two separate PostgreSQL instances. Render supports [additional databases within one instance](https://render.com/docs/postgresql-creating-connecting#adding-multiple-databases-to-a-single-instance).

The Render build context is the repository root, Dockerfile is `backend/Dockerfile`, and the API listens on port 8080. `/health/ready` checks both shards and Redis. Startup migrations and sample seeding are explicitly enabled by the blueprint. On an established production service, run migrations separately with suitable database permissions.

Render’s free web services sleep after idle periods; the first request can take around a minute. The background worker sleeps with the web service. **This free PostgreSQL instance expires on 10 January 2027 at 17:44 UTC (23:14 IST).** Export/migrate both databases to another provider before expiry if the demo must remain available. The Blueprint never automatically upgrades a resource to a paid plan. Account bandwidth/build allowances still apply; selecting free compute alone is not a universal billing cap. [Render free-service documentation](https://render.com/docs/free)

The Blueprint uses manual deploys with automatic Blueprint syncing disabled. Future code pushes do not automatically redeploy the Render API; trigger a deploy only after CI succeeds. Review future infrastructure plans before applying them. Existing services in the workspace are not adopted by this Blueprint.

Cloudflare’s native container hosting requires a paid Workers plan, so it is deliberately outside this free-only deployment. [Cloudflare Containers pricing](https://developers.cloudflare.com/containers/platform/pricing/)

## Release configuration and verification

1. Verify the API’s `/health/ready` returns 200 and run the integration smoke checks against the hosted instance.
2. `frontend/src/environments/environment.production.ts` contains the exact HTTPS Render origin and `preview: false`. Angular replaces the base environment only for production builds. `environment.ts` keeps the local development proxy, and the preview configuration replaces the environment with its browser adapter.
3. Add that exact origin to `connect-src` in `frontend/public/_headers`. Keep the other CSP restrictions.
4. Set the API’s `Cors__Origins__0` to the exact HTTPS Cloudflare origin. No wildcard CORS or cookie sharing is required; the app uses short-lived bearer tokens held in memory.
5. Run `npm run deploy`, which builds the connected frontend, checks its CSP-compatible bootstrap, and deploys it with Wrangler. `deploy:preview` intentionally builds the IndexedDB adapter.
6. Verify a deep link, create/reply/status flow, tenant switch, exports, readiness, and the Engineering diagnostics against the actual API.

Demo login intentionally allows visitors to choose fictional sample accounts. Replace it with an OIDC identity provider and real membership authorization before storing real organizational data. The backend is a runnable portfolio system, not a claim of production certification.

## Rollback and local cleanup

Cloudflare versions can roll back the frontend assets. They do not roll back PostgreSQL data or browser IndexedDB. Back up persistent databases before schema changes. `docker compose stop` pauses only Relay containers and preserves their volumes. `docker compose down` removes Relay containers and its network while retaining data volumes; avoid `-v` unless you intend to delete the local demo databases.
