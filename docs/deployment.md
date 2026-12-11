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

`render.yaml` describes **one free Docker web service**. It does not create paid resources or ephemeral databases. Before applying it, supply:

- A persistent PostgreSQL connection for `ConnectionStrings__alpha`.
- A persistent PostgreSQL connection for `ConnectionStrings__beta`.
- A Redis connection for `ConnectionStrings__redis`.
- The actual Cloudflare site origin in `Cors__Origins__0`.
- A generated signing secret of at least 32 bytes (`Auth__SigningKey`; the blueprint generates one).

Use TLS according to each database provider’s connection instructions. Do not paste secrets into the repository or chat. The local `.env.example` values are deliberately public, development-only placeholders and must not be reused for hosting.

The Render build context is the repository root, Dockerfile is `backend/Dockerfile`, and the API listens on port 8080. `/health/ready` checks both shards and Redis. Startup migrations and sample seeding are explicitly enabled by the blueprint. On an established production service, run migrations separately with suitable database permissions.

Render’s free web services sleep after idle periods; the first request can take around a minute. The background worker sleeps with the web service. Free Render PostgreSQL databases expire after 30 days, so they are not silently provisioned here. External free-tier storage requires a separate account and its own quotas. Review the account’s bandwidth/build spend controls before deploying: selecting a free compute plan alone is not a universal billing cap. [Render free-service documentation](https://render.com/docs/free)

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
