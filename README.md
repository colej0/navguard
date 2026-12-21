# NavGuard — Menu & Collection Backup

NavGuard is a paid Shopify App Store app that takes automated backups of **collections**, **navigation menus** (up to 3 levels), and **URL redirects**, shows field-level visual diffs, and restores a single resource in one click.

It uses the official Shopify React Router TypeScript stack (`@shopify/shopify-app-react-router`, App Bridge v4, Polaris web components) and Prisma (SQLite locally, Postgres in production). Admin API version: **2026-10**. Scopes are non-PCD:

```
read_products,write_products,read_online_store_navigation,write_online_store_navigation
```

## Prerequisites

- Node.js 22.20+ (or 24.5+)
- A Shopify Partner account and a development store
- [Shopify CLI](https://shopify.dev/docs/apps/tools/cli)

```shell
npm install -g @shopify/cli@latest
```

## Link a Partner app

```shell
npm install
cp .env.example .env
shopify app config link
```

`shopify app config link` writes your Partner app `client_id` into `shopify.app.toml`. Keep the scopes and webhook subscriptions in that file.

In the Partner Dashboard, configure Shopify App Pricing (Managed Pricing):

| Plan | Price | Trial |
| --- | --- | --- |
| Free | $0 | — |
| Guard | $14/mo or $139/yr | 7 days |
| Guard Pro | $29/mo or $289/yr | 7 days |

Set `SHOPIFY_APP_HANDLE` to the app handle shown in the Partner Dashboard (default `navguard`).

## Run on a dev store

```shell
shopify app dev
```

Press `P` to open the app URL, install it on the development store, and confirm the embedded dashboard loads. The first authenticated visit writes an initial baseline snapshot.

Local defaults:

- SQLite database at `prisma/dev.sqlite`
- `RESEND_API_KEY` unset → email alerts no-op
- `PLAN_OVERRIDE=GUARD_PRO` can be set in `.env` to exercise paid features without a live subscription

Useful scripts:

```shell
npm run typecheck
npm run lint
npm test
npm run build
```

## Deploy to Render

`render.yaml` provisions a free Node web service and a free Postgres database. Render injects the database URL as `DATABASE_URL` (`postgresql://...` or `postgres://...`). On startup, NavGuard switches the Prisma provider to `postgresql` and runs `prisma db push`.

1. Push this repository to GitHub and create a Render Blueprint from `render.yaml`.
2. When Render prompts, set `SHOPIFY_API_SECRET`, `CRON_SECRET`, and optionally `RESEND_API_KEY`. Set `SHOPIFY_APP_URL` to the Render service origin, for example `https://navguard.onrender.com`.
3. In the Shopify Dev Dashboard, set the app URL to that origin, the allowed redirection URL to `https://YOUR_RENDER_HOST/auth/callback`, privacy to `/privacy`, and support to `/support`.
4. Render health-checks `/privacy`. The free web service sleeps after idle time, so the first request after a sleep can be slow.

`NODE_ENV=production` is set on the service. `.npmrc` keeps devDependencies installed during `npm ci` so the Vite build can run. `.node-version` pins Node 22.24.0.

## Deploy to production

1. Provision Postgres (Neon, Supabase, Render, Fly, etc.) and set:

   ```shell
   DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/navguard?sslmode=require"
   SHOPIFY_API_KEY=...
   SHOPIFY_API_SECRET=...
   SHOPIFY_APP_URL="https://your-app-host.example"
   SCOPES="read_products,write_products,read_online_store_navigation,write_online_store_navigation"
   CRON_SECRET="long-random-string"
   RESEND_API_KEY="re_..."   # optional in staging
   ```

2. Build and start. `npm run start` runs Prisma setup, then serves the app on `0.0.0.0`:

   ```shell
   npm install
   npm run build
   npm run start
   ```

   If `DATABASE_URL` is unset, the start script stores SQLite at `/data/navguard.sqlite` when `/data` is writable, otherwise `./data/navguard.sqlite`. SQLite hosts run `prisma migrate deploy`. Postgres hosts run `prisma db push` because the checked-in migrations are SQLite SQL. `scripts/prisma-provider.mjs` switches the Prisma datasource to `postgresql` when `DATABASE_URL` is a Postgres URL, and to `sqlite` otherwise.

   The hosted app is public. It has no Grok Bot sign-in gate and no app password. Shopify Admin embeds it with OAuth and session tokens. Webhooks are verified with Shopify HMAC. `/privacy` and `/support` return 200 without a Shopify session.

3. Push app config (scopes, webhooks, URLs) to Shopify:

   ```shell
   shopify app deploy
   ```

4. Point Shopify’s application URL and allowed redirection URLs at the production host. Privacy Policy URL: `https://your-app-host.example/privacy`. Support URL: `https://your-app-host.example/support`.

5. Schedule the daily snapshot runner (Render Cron, GitHub Actions, Fly machines, etc.) to `POST /internal/cron/daily` with:

   - `x-navguard-cron-timestamp`: current epoch ms
   - `x-navguard-cron-signature`: HMAC-SHA256 hex of the timestamp using `CRON_SECRET`

   ```shell
   SHOPIFY_APP_URL=https://your-app-host.example CRON_SECRET=... npm run cron:daily
   ```

   Because Shopify Admin API 2026-10 does not publish menu webhook topics, also schedule `POST /internal/cron/menus` (for example every 15 minutes) with the same headers:

   ```shell
   SHOPIFY_APP_URL=https://your-app-host.example CRON_SECRET=... npm run cron:menus
   ```

A `Dockerfile` is included for container hosts. The process must stay warm so webhooks do not time out.

## Architecture notes

- Snapshots store per-resource versions and dedupe unchanged `contentHash` values so daily runs stay small.
- Collection restore uses `collectionCreate` / `collectionUpdate` with the 2026-10 `sources` + `inclusion` model, then `collectionReorderProducts` for `MANUAL` sort order, polling the async `job`.
- Menu restore uses `menuUpdate` when the menu still exists and `menuCreate` when it was deleted.
- Redirect restore uses `urlRedirectCreate` (or `urlRedirectUpdate` when the path still exists).
- Every restore writes a **Pre-Restore Checkpoint** and a restore audit log.
- Plan gates are enforced from `currentAppInstallation { activeSubscriptions { name status } }`. Upgrade buttons open Shopify’s hosted plan selection page. Set `BILLING_MODE=billing_api` to create charges with `appSubscriptionCreate` instead.

## Shopify Dev Dashboard URLs

After the public host is known, set these on app `462720499713` (`NavGuard: Menus & Collections`):

- App URL: `https://YOUR_PUBLIC_HOST`
- Allowed redirection URL: `https://YOUR_PUBLIC_HOST/auth/callback`
- Privacy policy: `https://YOUR_PUBLIC_HOST/privacy`
- Support: `https://YOUR_PUBLIC_HOST/support`
- Webhook API version: `2026-10`
- Webhook paths:
  - `/webhooks/app/uninstalled`
  - `/webhooks/app/scopes_update`
  - `/webhooks/app/subscriptions_update`
  - `/webhooks/collections/create`
  - `/webhooks/collections/update`
  - `/webhooks/collections/delete`
  - `/webhooks/customers/data_request`
  - `/webhooks/customers/redact`
  - `/webhooks/shop/redact`

Required runtime env vars: `SHOPIFY_API_SECRET`, `SHOPIFY_APP_URL`, `CRON_SECRET`. `SHOPIFY_API_KEY` defaults to the public client ID `feeacd6d7d02e73c0ae6db724123f9da`. Optional: `DATABASE_URL`, `RESEND_API_KEY`.

## App Store checklist

- GraphQL Admin API only
- Embedded App Bridge session-token auth
- Mandatory compliance webhooks: `customers/data_request`, `customers/redact`, `shop/redact`
- Public `/privacy` and `/support` routes
