# Appointer Console — PRD (MVP)

> **Status:** Draft for build. Written 2026-07-22.
> **Owner:** hbela (founder/operator).
> **Companion repo:** `sunshine-dental` — the per-clinic product this console manages.

---

## 1. Summary

**Appointer Console** is an internal, operator-only web app for running the dental
AI-receptionist business across a fleet of independently deployed clinic stacks.

Today each customer gets its own isolated stack — own domain, own Postgres, own encryption
key, own Retell agent, own Coolify resource — all built from one `main` branch and selected
by a `CLINIC_ID` env var (see the companion repo's `docs/onboarding-new-clinic.md`). That
model is deliberate and correct for the first ~10 customers, but it leaves the **business**
un-instrumented: clinic state lives in Obsidian notes, health is checked by hand or through
UptimeRobot email, and billing would be manual invoices.

The console gives one place to answer two questions:

1. **Is every clinic up?** — and, specific to this product, is any clinic sitting
   `encryption: locked` after a restart, silently failing bookings?
2. **Who is paying, and who is about to stop?** — subscription status straight from Stripe,
   with the past-due and cancelling lists that need action this week.

Plus a third, quieter job: track a clinic from **lead → live** so onboarding #4 is a
checklist, not a memory exercise.

The console **observes**. It never provisions infrastructure and never reads patient data.

---

## 2. Problem

| Today | Cost |
|---|---|
| Clinic list lives in personal notes | No shared truth; onboarding state is remembered, not recorded |
| Health = UptimeRobot email per clinic | Alerts arrive per-monitor with no fleet view; a *locked* encryption state is not distinguishable from healthy without opening the JSON |
| Billing = manual | Renewals, failed cards and cancellations depend on the founder noticing |
| Onboarding = a 235-line runbook | Works, but nothing records *how far along* a given clinic is |

At 2 clinics this is annoying. At 6 it starts costing money (a missed failed payment, an
outage discovered by the customer). The console is the cheapest fix that scales to the ~10
clinics before real multi-tenancy (Path B in the companion repo's `business-model.md`) is
worth building.

---

## 3. Goals & non-goals

### Goals (MVP)

- **G1** — A single fleet-health screen showing every clinic's live status within ~5 minutes
  of a change, including the product-specific `encryption: locked` failure mode.
- **G2** — Subscription state for every clinic synced automatically from Stripe; zero manual
  bookkeeping to answer "is this clinic paying?".
- **G3** — Every clinic recorded once, with its lifecycle stage and an onboarding checklist
  derived from the existing runbook.
- **G4** — Operable by one person in a browser, deployable as one more Coolify resource.

### Non-goals (explicitly out of MVP)

- ❌ **Provisioning automation** — no Coolify API, no DNS writes, no Retell agent creation.
  Onboarding stays the manual runbook; the console only *tracks* it.
- ❌ **Reading tenant databases** — no per-clinic API keys stored, no patient or appointment
  data. The console talks to public health endpoints only.
- ❌ **Metered per-minute overage billing** — flat plans only. Overage needs a usage feed
  that does not exist yet (see §11).
- ❌ **Clinic-owner portal / self-serve signup** — customers never log in here. They get
  Stripe-hosted Checkout and Billing Portal links by email.
- ❌ **Multi-currency** — EUR only.
- ❌ **i18n** — English only; this is an internal tool.
- ❌ **Mobile app / PWA** — responsive web is enough.

---

## 4. Users & roles

Invite-only. There is no public registration route; an `OWNER` creates accounts.

| Role | Can |
|---|---|
| `OWNER` | Everything: create/edit/delete clinics, all billing actions (checkout links, portal links, resync), manage operator users and settings |
| `STAFF` | Read everything; add notes; tick onboarding checklist items. **No** billing actions, **no** user management, **no** clinic deletion |

Expected scale: 1–3 accounts. Authorization is enforced server-side on every mutating route,
not just hidden in the UI.

---

## 5. Data model

Prisma 6 + PostgreSQL 17.

### 5.1 `Clinic`

The central record. One row per customer, whether or not they are live yet.

| Field | Notes |
|---|---|
| `id` | cuid |
| `slug` | **Must equal the tenant stack's `CLINIC_ID`** (e.g. `corona`). Unique. This is the join key to everything in the companion repo. |
| `displayName`, `legalName` | |
| `ownerName`, `ownerEmail`, `ownerPhone` | Business contact — the person who signs and pays |
| `country`, `timezone` | |
| `domain` | e.g. `corona.appointer.hu` |
| `healthUrl` | e.g. `https://corona.appointer.hu/api/health`. Defaulted from `domain`, editable. Nullable — a LEAD has none. |
| `status` | `LEAD \| INTAKE \| PROVISIONING \| PILOT \| ACTIVE \| PAUSED \| CHURNED` |
| `plan` | `STARTER \| PROFESSIONAL \| MULTI_LOCATION \| PILOT \| NONE` |
| `goLiveAt`, `churnedAt`, `churnReason` | |
| `links` | JSON: Sentry project URLs, UptimeRobot monitor, healthchecks.io check, n8n webhook prefix, Retell `agent_id` / `llm_id`, Coolify resource URL |
| `monitoringEnabled` | Bool — skip polling for LEAD/CHURNED clinics |
| `lastCheckAt`, `lastStatus`, `consecutiveFailures` | Denormalised from the poller so the dashboard is one query |
| `notes` | Markdown free-text |
| `createdAt`, `updatedAt` | |

Lifecycle transitions are free (any → any) but recorded in `AuditLog`; entering `ACTIVE`
stamps `goLiveAt`, entering `CHURNED` stamps `churnedAt` and requires a reason.

### 5.2 `Subscription`

A **mirror** of Stripe, never the source of truth. One current row per clinic.

`clinicId` · `stripeCustomerId` · `stripeSubscriptionId` · `stripePriceId` · `plan` ·
`status` (Stripe's own: `trialing|active|past_due|canceled|incomplete|unpaid|paused`) ·
`interval` (`month|year`) · `unitAmountCents` · `currency` · `mrrCents` (annual normalised
÷12) · `currentPeriodEnd` · `cancelAtPeriodEnd` · `trialEndsAt` · `syncedAt`.

### 5.3 `Invoice`

Written from webhooks, read by the billing-exceptions lists.
`stripeInvoiceId` · `clinicId` · `amountDueCents` · `amountPaidCents` · `currency` ·
`status` · `hostedInvoiceUrl` · `periodStart/End` · `dueDate` · `paidAt` · `attemptCount`.

### 5.4 `HealthCheck`

Append-only time series, one row per clinic per poll.
`clinicId` · `checkedAt` · `outcome` (`OK | LOCKED | DB_DOWN | HTTP_ERROR | UNREACHABLE`) ·
`httpStatus` · `db` · `encryption` · `keyFingerprint` · `latencyMs` · `error`.

Indexed on `(clinicId, checkedAt DESC)`. **Retention 90 days**, pruned by a daily job — this
table grows at ~288 rows/clinic/day at a 5-minute interval and is the only table that grows
without bound.

> `keyFingerprint` is stored because a clinic booting with an *unexpected* fingerprint means
> someone restored the wrong database or unlocked with the wrong key — worth surfacing.

### 5.5 `Incident`

Exists so alerts fire once per outage, not once per poll.
`clinicId` · `kind` (`DOWN | DB_DOWN | LOCKED | CERT_EXPIRING`) · `openedAt` · `closedAt` ·
`lastOutcome` · `notifiedAt` · `acknowledgedAt`, `acknowledgedById` · `note`.

### 5.6 `ChecklistItem`

Per clinic, seeded from a template on creation. `clinicId` · `key` · `phase` · `label` ·
`order` · `done` · `doneAt` · `doneById` · `note`.

Template (mirrors the runbook section by section — see §9):

| Phase | Items |
|---|---|
| 0 · Contract | Agreement signed · DPA signed · Intake form complete · Intake saved as `docs/clinics/<id>.md` |
| 1 · Config | `packages/shared/src/clinics/<id>.ts` written · Registered in `clinic.ts` · Branding assets · `pnpm check-types` + local FAQ check · Merged to `main` |
| 2 · Stack | DNS A record · Coolify resource + domain + SSL · Env vars set (incl. `VITE_CLINIC_ID` as **build** var) · Key ceremony + escrow tested · Deployed · Seeded `--minimal` · Unlocked, seeded passwords changed · Nightly backup scheduled · **Restore drill passed** |
| 3 · n8n | 3 workflows imported on clinic-scoped paths · HTTP nodes repointed + API key · FAQ node → `/api/faq` · Gmail credential + manager recipient · Activated & smoke-tested |
| 4 · Retell | Agent cloned (`pnpm retell:clone`) · Prompt reviewed line by line · Voice set · **Agent published** · Test number validated · `agent_id`/`llm_id` recorded · Real +36 number live |
| 5 · Monitoring | UptimeRobot (health + bare domain) · Sentry projects · healthchecks.io · Added to `monitoring-runbook.md` · **Added to this console** |
| 6 · Go-live | Health green & unlocked · FAQ returns *this* clinic's facts · Branding correct in all languages · Chat booking + email · Voice booking + post-call email · **Cross-tenant check clean** · Subscription active in Stripe |

### 5.7 Supporting

- **`User` / `Session` / `Account` / `Verification`** — better-auth tables; `role` is a
  Prisma enum (`OWNER | STAFF`).
- **`AuditLog`** — `actorId` · `action` · `entity` · `entityId` · `meta` JSON · `createdAt`.
  Written for every mutation. Cheap, and the only way to reconstruct "who changed this plan".
- **`StripeEvent`** — `id` (Stripe's event id, PK) · `type` · `receivedAt` · `processedAt` ·
  `error`. Webhook idempotency: an event id already present is acknowledged and skipped.

### 5.8 Data-protection rule (design constraint)

> The console database contains **no patient data**. It stores business contacts and
> operational metadata only. It reads only the *public, unauthenticated* `/api/health`
> endpoint of each stack, so it holds **no tenant credentials** — no `FASTIFY_API_KEY`, no
> `ENCRYPTION_KEY`, no database URL.

This is what keeps the console outside the clinical GDPR boundary and makes a console
compromise a business-embarrassment rather than a patient-data breach. Any future feature
that would store a tenant secret must be weighed against losing this property.

---

## 6. Functional requirements — screens

### 6.1 Login
Email + password (better-auth). No signup link. Session cookie, 30-day expiry.

### 6.2 Fleet dashboard — the landing page

The screen the operator leaves open. Top to bottom:

1. **Status counters** — Up · Down · Locked · No data. Each is a filter link.
2. **Open incidents** — clinic, kind, age ("down 14 min"), acknowledge button, link to
   detail. Empty state ("All clear") is the normal state and should look calm, not blank.
3. **Clinic grid** — one card per monitored clinic: status dot, name, lifecycle badge, last
   seen, 24 h uptime %, median latency. Sorted worst-first.
4. **Business strip** (secondary, one line) — active clinics · MRR · past-due count. Deep
   links to the billing page.

Auto-refreshes on a TanStack Query interval (30 s).

### 6.3 Clinics list
Table with status/plan filters and search. Columns: name, slug, lifecycle, health, plan,
subscription status, MRR, go-live date. Row → detail.

### 6.4 Clinic detail
Tabbed, one route with sub-views:

- **Overview** — identity, contact, domain, and the reference-links block (Sentry,
  UptimeRobot, Coolify, n8n, Retell ids) as click-through links. This page should be the
  answer to "where is everything for this clinic".
- **Health** — last 24 h / 7 d timeline, latency chart, outcome breakdown, current
  `keyFingerprint`, incident history, and a **Check now** button.
- **Subscription** — plan, Stripe status, current period end, next invoice, recent invoices;
  actions: *Create checkout link* (copies a URL), *Open billing portal*, *Resync from
  Stripe*. `OWNER` only.
- **Onboarding** — the checklist, grouped by phase, with progress per phase.
- **Notes** — markdown notes + the clinic's audit trail.

### 6.5 New clinic
One form: slug, display name, legal name, owner contact, country, timezone, domain, health
URL (auto-filled from domain), plan, lifecycle status. On save, seeds the checklist from the
template. Slug is validated as lowercase-kebab and unique.

### 6.6 Billing
Subscriptions table (clinic, plan, status, MRR, period end, cancel-at-period-end) plus three
exception lists that are the actual point of the page: **Past due**, **Trial ending ≤7 days**,
**Cancelling at period end**. Header shows MRR, ARR, active count.

### 6.7 Settings
Operator users (invite, role, deactivate) · plan ↔ Stripe price mapping (read-only display
of configured price IDs, with a validity check against Stripe) · alert email recipients ·
poll interval · a manual "resync all subscriptions" button.

---

## 7. Health monitoring

### 7.1 The probe

A scheduler inside the API process (single instance — this is a one-container app; if it
ever scales out, move to a locked cron row).

- Every `HEALTH_POLL_MINUTES` (default **5**), select clinics with `monitoringEnabled` and a
  `healthUrl`.
- `GET healthUrl`, 5 s timeout via `AbortController`, concurrency capped at 5, small random
  jitter so 20 clinics are not hit in the same tick.
- Record one `HealthCheck` row; update the clinic's denormalised `lastCheckAt` /
  `lastStatus` / `consecutiveFailures`.

### 7.2 Interpreting the response

The tenant endpoint (companion repo `apps/api/src/routes/health.routes.ts`) returns:

```jsonc
// 200
{ "status": "ok", "db": "ok", "encryption": "unlocked" | "locked",
  "keyFingerprint": "…", "time": "2026-07-22T…" }
// 503
{ "status": "error", "db": "down", "encryption": "…", "time": "…" }
```

| Condition | Outcome |
|---|---|
| 200, `db: ok`, `encryption: unlocked` | `OK` |
| 200, `db: ok`, `encryption: locked` | `LOCKED` |
| 503 or `db: down` | `DB_DOWN` |
| Other non-2xx | `HTTP_ERROR` |
| Timeout / DNS / TLS failure | `UNREACHABLE` |

`LOCKED` deserves its own treatment in the UI: the stack is *up* but every booking that
touches patient data fails. It is the most likely real-world incident, because the API boots
locked after **every** restart by design and needs a human to paste the master key.

### 7.3 Incidents & alerts

- **Open** after 3 consecutive non-`OK` checks (≈15 min), or immediately after 15 minutes of
  continuous `LOCKED`.
- **Close** on the first `OK`.
- **Notify** on open and on close: email via SMTP to `ALERT_EMAIL_TO`; optionally POST to an
  n8n webhook if `ALERT_WEBHOOK_URL` is set. One email per incident, never per poll.

> **This complements UptimeRobot, it does not replace it.** The console can itself be down,
> and an external prober is the only thing that catches that. UptimeRobot stays the
> authoritative alarm; the console is the fleet *view* and the product-aware layer (locked
> state, key fingerprint, incident history next to the customer record).

The console's own `/api/health` is monitored by UptimeRobot like any clinic.

---

## 8. Billing (Stripe)

### 8.1 Products & prices

Created **in the Stripe dashboard**, not from code. Prices mirror the tiers in the companion
repo's `business-model.md` §3:

| Plan | Monthly (EUR) | Annual | Notes |
|---|---|---|---|
| Starter | 249–299 | ~2 months free | 1 location, ≤3 providers, ~400 min |
| Professional ⭐ | 499–599 | ~2 months free | 1 location, unlimited providers, ~1,000 min |
| Multi-Location | 899+ / custom | custom | Groups & DSOs |
| Pilot / founding | 99–149 | — | First 3–5 clinics, in exchange for a reference |

Plus a one-off **setup fee** price (€300–1,000), added as a second Checkout line item and
waivable.

Price IDs live in `apps/api/src/config/plans.ts` and are validated against Stripe at boot —
a stale price ID must fail loudly, not silently at the moment a customer clicks Pay.

Included minutes are **descriptive only** in the MVP; nothing meters them (§11).

### 8.2 Starting a subscription

Operator opens the clinic → *Create checkout link*:

- `stripe.checkout.sessions.create({ mode: 'subscription' })`
- line items: the plan price (+ optional setup fee, `quantity: 1`, one-time)
- `client_reference_id = clinic.id`, `metadata.clinicSlug`
- customer: reuse `stripeCustomerId` if present, else `customer_email` prefilled
- `success_url` / `cancel_url` back into the console

The console copies the URL; the operator emails it. No card data ever touches our systems.

### 8.3 Managing a subscription

*Open billing portal* → `stripe.billingPortal.sessions.create({ customer })`. The customer
updates cards, downloads invoices, and cancels there. Plan changes and cancellations happen
in Stripe or the portal — **the console does not write subscription state**, so the mirror
can never drift into being authoritative.

### 8.4 Webhook sync

`POST /api/stripe/webhook`, raw body (Fastify `addContentTypeParser` for
`application/json` on that route only), signature verified with `STRIPE_WEBHOOK_SECRET`.
Idempotent via `StripeEvent`.

Handled: `checkout.session.completed` (link customer+subscription to the clinic via
`client_reference_id`) · `customer.subscription.created|updated|deleted` (upsert the mirror,
recompute `mrrCents`) · `invoice.paid` · `invoice.payment_failed` (upsert `Invoice`; raise a
billing exception).

Unknown event types are acknowledged with 200 and ignored. Handler failures return 500 so
Stripe retries; the error is stored on `StripeEvent` and surfaced in settings.

A manual **Resync** (per clinic and global) refetches subscriptions and invoices — the
escape hatch for missed webhooks.

### 8.5 MRR

`mrrCents` = monthly price, or annual ÷ 12. Fleet MRR sums clinics whose subscription status
is `active` or `trialing`. Setup fees are excluded (one-off, not recurring).

---

## 9. Onboarding tracking

The checklist template (§5.6) is a 1:1 mirror of the companion repo's
`docs/onboarding-new-clinic.md` phases 0–6. It does not replace the runbook — it records
progress against it. Each item's label matches the runbook wording so the two never drift
in meaning; the runbook stays the instructions, the console stays the state.

Two items are flagged as **blocking go-live** and shown in red until done, because both are
recoverable-only-before-launch mistakes: **restore drill passed** and **cross-tenant check
clean**.

---

## 10. Technical design

### 10.1 Stack

Deliberately identical to the companion repo so patterns, idioms and muscle memory transfer.

**API** — Node 22, Fastify 5, `fastify-type-provider-zod` + Zod schemas, Prisma 6,
PostgreSQL 17, better-auth (`admin` plugin, `defaultRole: 'STAFF'`, `adminRoles: ['OWNER']`,
roles as a Prisma enum — same shape as the companion repo's `apps/api/src/lib/auth.ts`),
`@fastify/helmet` / `cors` / `sensible`, `@fastify/swagger` + swagger-ui, `@sentry/node`,
`stripe`, `nodemailer`.

**Web** — React 19, Vite 7, TanStack Router (file-based) + TanStack Query, Tailwind v4,
`radix-ui`, `lucide-react`, `date-fns`, `@sentry/react`. No i18n, no PWA, no service worker.

**Repo** — pnpm workspace + Turborepo:

```
appointer-console/
  apps/api/          Fastify + Prisma + Stripe + poller
  apps/web/          React dashboard
  packages/shared/   Types shared by both (plan enums, health outcomes, DTOs)
  packages/typescript-config/
  docker-compose.yml
  docs/PRD.md
```

> **Windows pnpm gotcha:** with the hoisted linker, incremental `pnpm add` can abort on a
> temp-dir rename. Scaffold dependencies with `pnpm add --lockfile-only`, then a clean
> `pnpm install`.

### 10.2 API surface

| Route | Notes |
|---|---|
| `GET /api/health` | The console's own — public, DB-probing |
| `POST /api/auth/*` | better-auth handler |
| `GET/POST /api/clinics`, `GET/PATCH/DELETE /api/clinics/:id` | delete = `OWNER`, soft |
| `GET /api/clinics/:id/health?range=24h\|7d` · `POST /api/clinics/:id/check` | |
| `GET/PATCH /api/clinics/:id/checklist[/:itemId]` | |
| `GET /api/dashboard/summary` | counters + incidents + grid, one query |
| `GET /api/incidents` · `POST /api/incidents/:id/ack` | |
| `GET /api/billing/summary` · `GET /api/subscriptions` | |
| `POST /api/clinics/:id/billing/checkout` · `/portal` · `/resync` | `OWNER` |
| `POST /api/stripe/webhook` | raw body, signature-verified, unauthenticated by design |
| `GET/POST /api/users`, `PATCH /api/users/:id` | `OWNER` |

### 10.3 Configuration

| Var | Purpose |
|---|---|
| `DATABASE_URL` | Postgres |
| `WEB_ORIGIN`, `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET` | auth/CORS |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | billing |
| `SENTRY_DSN` / `VITE_SENTRY_DSN` (**build** var) | error tracking |
| `SMTP_HOST/PORT/USER/PASS/FROM`, `ALERT_EMAIL_TO` | alerts |
| `ALERT_WEBHOOK_URL` | optional n8n alert relay |
| `HEALTH_POLL_MINUTES` (default 5), `HEALTH_RETENTION_DAYS` (default 90) | poller |
| `BOOTSTRAP_OWNER_EMAIL` | creates the first `OWNER` on an empty DB, then is ignored |

### 10.4 Deployment

Its own Coolify resource on the existing Hetzner VPS, from a `docker-compose.yml` modelled
on the companion repo's (`db` + `api` + `web` + `backup`; nginx in `web` reverse-proxies
`/api`; only `web` gets a domain). Domain **`console.appointer.hu`**, Coolify-generated TLS.
Nightly encrypted `pg_dump` to the Hetzner Storage Box via the same backup container
pattern, with a healthchecks.io dead-man's switch. Its own Sentry projects
(`console-api`, `console-web`) and an UptimeRobot monitor on its `/api/health`.

Schema syncs at boot with `prisma db push`, matching the companion repo's deployment.

---

## 11. Security & compliance

- **Invite-only auth.** No public registration. `BOOTSTRAP_OWNER_EMAIL` seeds the first
  account on an empty database only.
- **Server-side authorization** on every mutating route (`OWNER` vs `STAFF`), not just UI
  gating.
- **No patient data, no tenant secrets** — the §5.8 rule. Health polling uses public
  endpoints only.
- **Stripe:** secret key server-side only, webhook signatures verified, no card data stored,
  no PAN ever transits the console (Checkout + Portal are hosted).
- **Personal data:** clinic owner names, emails and phone numbers *are* personal data under
  GDPR even though no patient data is present. Documented retention: purge contact details
  24 months after `churnedAt`; a delete request removes the contact fields while retaining
  the anonymised billing history required for accounting.
- **Audit log** on all mutations.
- **Backups** with a restore drill before the console is relied on — same standard demanded
  of clinic stacks.
- Rate-limit login; Helmet defaults; strict CORS to `WEB_ORIGIN`.

---

## 12. Milestones

| # | Scope | Done when |
|---|---|---|
| **M1** | Repo scaffold (pnpm + Turbo, api + web + shared), Prisma schema, better-auth login, Clinic CRUD + lifecycle, clinics list & detail shell | A clinic can be created and edited in the browser |
| **M2** | Health poller, `HealthCheck` + `Incident`, fleet dashboard, alert email, check-now, retention prune | Stopping the dev stack raises an incident and sends one email; restarting closes it |
| **M3** | Stripe: plan config, checkout link, portal link, webhook sync, invoices, billing page + exception lists | A test-mode checkout flips a clinic to `active` in the console with no manual entry |
| **M4** | Checklist template + UI, settings, audit log, docker-compose, Coolify deploy, Sentry + UptimeRobot + backups | `console.appointer.hu` is live, monitored and backed up |

**M2 is independently useful** — if the project stalled there, it would still have paid for
itself.

Rough effort, solo: M1 ~2 days, M2 ~2 days, M3 ~2–3 days, M4 ~1–2 days → **~1.5–2 weeks**.

---

## 13. Success criteria

1. An outage or a stuck `locked` state on any clinic is visible in the console, and has
   produced exactly one alert email, within ~15 minutes.
2. Every `ACTIVE` clinic's subscription status in the console matches Stripe, with no manual
   data entry, for a full month.
3. The next clinic is taken lead → live entirely through the console's checklist.
4. Clinic state stops being maintained in Obsidian.
5. The founder opens the console daily by choice, not discipline.

---

## 14. Open questions (not blockers)

- **Usage & COGS per clinic.** The most valuable thing missing: calls, minutes and margin
  per clinic. It needs an authenticated read endpoint on the tenant side (e.g.
  `GET /api/usage?month=` returning counts only, no PII) plus a per-clinic API key in the
  console — which would break the §5.8 "no tenant secrets" property. Worth doing, worth
  doing deliberately, with a scoped read-only key rather than the existing
  `FASTIFY_API_KEY`. Deferred to v2, and it is the prerequisite for metered overage billing.
- **Provisioning automation.** Coolify has an API; the Retell clone script already exists in
  the companion repo. A "provision" button is feasible but concentrates significant blast
  radius in a web app. Revisit at ~6 clinics, and only with a dry-run-first design.
- **Clinic-owner read-only portal.** Would let customers see their own uptime and invoices.
  Attractive for retention, but it turns an internal tool into a customer-facing product
  with a much higher bar. Not before 10 clinics.
- **Where Retell/Twilio cost data comes from.** Both have APIs; pulling monthly spend per
  agent would complete the margin picture without touching tenant stacks at all — possibly a
  cheaper first step than tenant usage.

---

## 15. References (companion repo `sunshine-dental`)

| Doc | Why it matters here |
|---|---|
| `docs/business-model.md` | Pricing tiers, COGS, the Path A → Path B threshold |
| `docs/onboarding-new-clinic.md` | The runbook the checklist mirrors |
| `docs/new-clinic-onboarding-plan.md` | Why the fleet is shaped this way |
| `docs/monitoring-runbook.md` | Existing alert routing this console sits beside |
| `docs/disaster-recovery.md` | Key custody — why `encryption: locked` exists |
| `apps/api/src/routes/health.routes.ts` | The exact endpoint contract in §7.2 |
| `apps/api/src/lib/auth.ts` | The better-auth configuration this app copies |
| `packages/shared/src/clinic.ts` | The `CLINIC_ID` slugs that key `Clinic.slug` |
| `docker-compose.yml` | The deployment shape this app reuses |
