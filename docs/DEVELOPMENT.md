# Development

Local dev setup for Appointer Console. See [PRD.md](PRD.md) for scope.

## Prerequisites

- Node 22+ (tested on 24), pnpm 10
- PostgreSQL 17/18 running locally on `:5432`

## First-time setup

1. **Install dependencies** (from the repo root):

   ```bash
   pnpm install
   ```

   pnpm 10 blocks package build scripts by default; this repo allowlists Prisma
   and esbuild via `pnpm.onlyBuiltDependencies`, so they run on install.

2. **Create the database:**

   ```sql
   CREATE DATABASE appointer_console;
   ```

3. **Configure `apps/api/.env`** — the file already exists with a generated
   `BETTER_AUTH_SECRET` and your bootstrap owner email. Fill in the database
   password in `DATABASE_URL`:

   ```
   DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@localhost:5432/appointer_console?schema=public"
   ```

4. **Push the schema** and generate the client:

   ```bash
   pnpm --filter @appointer/api db:push
   ```

## Running

Two processes (separate terminals, or `pnpm dev` from the root to run both via
Turborepo):

```bash
pnpm --filter @appointer/api dev    # Fastify on :3001
pnpm --filter @appointer/web dev    # Vite on :5173  (proxies /api → :3001)
```

Open http://localhost:5173. On first boot with an empty database, the API prints
a one-time **bootstrap OWNER** email + password to its console — sign in with
those, then change the password.

## Useful commands

| Command | What |
|---|---|
| `pnpm check-types` | Typecheck every package |
| `pnpm build` | Build all packages |
| `pnpm --filter @appointer/api db:push` | Sync Prisma schema to the DB |
| `pnpm --filter @appointer/api db:studio` | Prisma Studio |
| `pnpm --filter @appointer/api bootstrap` | Create the first OWNER without booting the API |

## Layout

```
apps/api/          Fastify + Prisma + better-auth (+ Stripe & poller in M2/M3)
apps/web/          React 19 + Vite + TanStack Router/Query + Tailwind v4
packages/shared/   Enums, health interpretation, checklist template, DTOs
packages/typescript-config/
```

## Alerts (M2)

Incident email is sent through **Resend** (`RESEND_API_KEY`). Rules:

- An incident opens after **3 consecutive** non-OK checks, or after **15 minutes
  continuously LOCKED**; it closes on the first OK.
- Exactly **one** email on open and one on close — never per poll.
- With no `RESEND_API_KEY`/`ALERT_EMAIL_TO`, the mailer logs the message instead of
  sending, so the alert path still runs in development.
- `ALERT_WEBHOOK_URL` optionally relays the same events to n8n.

> `ALERT_EMAIL_FROM` must be on a domain verified in your Resend account, or Resend
> rejects the send. Currently `support@tanarock.hu` (verified).

## Billing (M3)

Stripe is optional — the app boots without it and billing actions return 503.

1. **Key.** Use a **restricted key** (`rk_`), not a secret key (`sk_`). It needs write
   on Customers, Checkout Sessions and Billing Portal, and read on Subscriptions,
   Invoices and Prices. Set `STRIPE_SECRET_KEY`.
2. **Catalog.** Create **one Product per plan** in the Dashboard, with monthly and
   annual **Prices** attached to that product as variants (never put different tiers
   on one product — Checkout shows the product name on every line item). Add a
   separate one-off product for the setup fee. Put the price ids in the
   `STRIPE_PRICE_*` vars; they are validated against Stripe at boot and a stale id is
   logged loudly.
3. **Webhook.** Locally:

   ```bash
   stripe listen --forward-to localhost:3001/api/stripe/webhook
   ```

   Copy the printed `whsec_…` into `STRIPE_WEBHOOK_SECRET`. In production, point a
   Dashboard endpoint at `https://console.appointer.hu/api/stripe/webhook`.

Notes:

- The console **never writes subscription state to Stripe** — plan changes and
  cancellations happen in Stripe or the Customer Portal, so the local mirror can
  never drift into being authoritative.
- `payment_method_types` is deliberately never sent, so Stripe serves dynamic payment
  methods configured in the Dashboard.
- Stripe does **not** guarantee event ordering: `invoice.paid` often arrives before
  `customer.subscription.created`. The webhook syncs the subscription first, and
  invoice→clinic resolution falls back through subscription and customer metadata.
- **Tax is not configured.** `automatic_tax` is off; enabling it without an active
  tax registration silently collects nothing. Revisit before charging real customers.
- Missed webhooks are recoverable with **Resync** (per clinic, or all from Billing).

## Milestone status

- **M1 (repo scaffold, auth, Clinic CRUD + lifecycle, clinics list & detail)** — done, verified.
- **M2 (health poller, incidents, fleet dashboard, alert email, check-now, retention prune)** — done, verified.
- **M3 (Stripe: plans, checkout + portal links, webhook sync, invoices, billing page)** — done, verified against a test sandbox.
- **M4 (settings, operator management, audit UI, Docker stack, backups)** — code done and
  verified locally. The **Coolify deploy itself is not done** — see
  [DEPLOYMENT.md](DEPLOYMENT.md); it needs server access, and the Docker images have not
  been built (no Docker on the dev machine).

## Settings

Most operational knobs are editable at runtime in **Settings**, stored in the `Setting`
table and falling back to the corresponding environment variable when unset:

| Setting | Env fallback |
|---|---|
| Alert email recipient | `ALERT_EMAIL_TO` |
| Alert webhook | `ALERT_WEBHOOK_URL` |
| Poll interval (minutes) | `HEALTH_POLL_MINUTES` |
| Health retention (days) | `HEALTH_RETENTION_DAYS` |

The poller reschedules itself from the current settings after each tick, so an interval
change applies without a redeploy. Secrets (API keys) stay in the environment and are
never stored in the database.
