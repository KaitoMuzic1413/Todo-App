# Cloudflare Workers deployment

The app deploys to **Cloudflare Workers Assets** on the **Workers Free plan**:

- Static frontend assets are served from `./frontend/dist` (SPA fallback enabled).
- Requests to `/api` and `/api/*` run `worker/index.js` first (`run_worker_first`) and are proxied to the Express backend running on Render (`API_ORIGIN`, default `https://todo-app-itr6.onrender.com`).
- The Worker preserves the browser `Origin` header (already allowed by the backend's `FRONTEND_URL` / `CORS_ORIGINS` on Render) and sets trusted `X-Forwarded-*` headers. Session cookies stay first-party because the browser only talks to the Worker's origin.
- Cloudflare Cron Triggers (`* * * * *` and `0 * * * *`) invoke the backend's secret-protected `/api/internal/jobs/reminders` and `/api/internal/jobs/maintenance` endpoints. Backend reminder claims are atomic in MongoDB, so jobs never send duplicate reminders.

Cloudflare Containers are **not** used because `/containers/*` APIs require a Workers Paid plan. The root `Dockerfile` is kept only for external container hosts (e.g. Render); Wrangler ignores it when `containers` is absent from `wrangler.jsonc`.

## Configuration

Non-secret configuration lives in `wrangler.jsonc`:

- `API_ORIGIN`: origin of the Render backend (no trailing path).
- `assets.directory`: `./frontend/dist`.

## Optional Worker secret for Cron jobs

Scheduled jobs require the same `INTERNAL_JOB_SECRET` (at least 32 random characters) to be set on **both** Render (backend environment variables) and the Cloudflare Worker:

```sh
npx wrangler@4.136.0 secret put INTERNAL_JOB_SECRET
```

Without this secret on the Worker, HTTP proxying still works normally and only the Cron trigger skips calling the backend.

## Deploy

- **Automatic (recommended):** push to `main`. Cloudflare Workers Builds runs `npm run build` and `npx wrangler deploy` on Cloudflare's build image — no local Docker or local Wrangler login needed.
- **Manual from a local machine (requires Docker only if `containers` is re-enabled):**

```sh
npm run build
npx wrangler@4.136.0 deploy
```

## Verify after deploy

1. Open `https://todo-app.kaitomuzicvn.workers.dev` and sign in (refresh token cookie is set on `/api/auth`).
2. Check `https://todo-app.kaitomuzicvn.workers.dev/api/health` returns `{"status":"ok",...}`.
3. Verify task CRUD, attachments, and calendar pages load without CORS or 403 origin errors.
