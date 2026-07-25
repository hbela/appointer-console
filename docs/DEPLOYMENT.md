# Deployment

Appointer Console runs as one more Coolify resource on the existing Hetzner VPS,
at **`console.appointer.hu`** (PRD §10.4).

Stack: `db` (Postgres 17) + `api` (Fastify) + `web` (nginx serving the SPA and
reverse-proxying `/api`) + `backup` (nightly encrypted `pg_dump`). Only `web` is
exposed; Coolify terminates TLS in front of it.

---

## 1. Prerequisites

- DNS **A record** `console.appointer.hu` → the VPS IP.
- A Sentry project pair (`console-api`, `console-web`).
- A healthchecks.io check for the backup dead-man's switch.
- An SSH keypair authorised on the Hetzner Storage Box.

## 2. Create the Coolify resource

1. **New Resource → Docker Compose**, pointed at this repository.
2. Compose file: `docker-compose.yml`.
3. Set the domain **on the `web` service only** → `https://console.appointer.hu`.
4. Add the environment variables below.
5. Deploy.

The API runs `prisma db push` at boot, matching the companion repo's deployment,
so there is no separate migration step.

## 3. Environment variables

Set these in Coolify (never commit them).

| Variable | Notes |
|---|---|
| `POSTGRES_PASSWORD` | **required** — generate a long random value |
| `POSTGRES_USER` / `POSTGRES_DB` | default `appointer` / `appointer_console` |
| `WEB_ORIGIN` | `https://console.appointer.hu` |
| `BETTER_AUTH_URL` | `https://console.appointer.hu` |
| `BETTER_AUTH_SECRET` | **required** — `openssl rand -base64 32` |
| `BOOTSTRAP_OWNER_EMAIL` | seeds the first OWNER on an empty DB, then ignored |
| `SENTRY_DSN` | `console-api` project |
| `VITE_SENTRY_DSN` | `console-web` project — a **build** arg, not runtime |
| `RESEND_API_KEY` | alert email |
| `ALERT_EMAIL_FROM` | must be on a Resend-verified domain |
| `ALERT_EMAIL_TO` | initial recipient; editable later in Settings |
| `STRIPE_SECRET_KEY` | prefer a **restricted** key (`rk_`) |
| `STRIPE_WEBHOOK_SECRET` | from the Dashboard endpoint created in step 5 |
| `STRIPE_PRICE_*` | the live price IDs |
| `BACKUP_PASSPHRASE` | **required** — encrypts the dump; store it in your password manager, *not* only here |
| `BACKUP_HEALTHCHECK_URL` | healthchecks.io ping URL |
| `STORAGE_BOX_HOST/USER/PORT/PATH` | Hetzner Storage Box |
| `STORAGE_BOX_KEY_PATH` | host path to the SSH key directory, mounted read-only |

> `VITE_*` variables are inlined into the bundle at **build** time. Changing one
> requires a rebuild, not just a restart.

## 4. First sign-in

On an empty database the API prints a one-time OWNER email and password to the
container logs. Sign in, **change the password immediately**, then create the
other operators from **Settings → Operators**.

## 5. Stripe webhook

Create an endpoint in the Stripe Dashboard:

```
https://console.appointer.hu/api/stripe/webhook
```

Subscribe to: `checkout.session.completed`, `customer.subscription.created`,
`customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`,
`invoice.payment_failed`. Copy the signing secret into `STRIPE_WEBHOOK_SECRET`.

Verify afterwards in **Settings → Stripe webhook events**; failures are listed
there with their error, and **Resync** is the escape hatch for missed events.

## 6. Monitoring

- **UptimeRobot** → `https://console.appointer.hu/api/health`. This is what
  catches the console itself being down — the internal poller cannot (PRD §7.3).
- **Sentry** — confirm both projects receive a test event.
- The console's own health endpoint is public and DB-probing, so a database
  outage surfaces as a 503.

## 7. Backups and the restore drill

The `backup` container dumps nightly at `BACKUP_AT_HOUR_UTC` (default 02:00 UTC),
gzips, encrypts with AES256, uploads to the Storage Box, prunes archives older
than `BACKUP_RETENTION_DAYS`, and pings healthchecks.io. A missed run trips the
dead-man's switch.

**Do the restore drill before relying on the console** — the same standard
demanded of clinic stacks:

```bash
# 1. Pull an archive from the Storage Box.
sftp -P 23 -i /path/key user@your-storagebox.de:./backups/appointer-console/<file>.sql.gz.gpg .

# 2. Decrypt and unpack.
gpg --batch --passphrase "$BACKUP_PASSPHRASE" -o dump.sql.gz -d <file>.sql.gz.gpg
gunzip dump.sql.gz

# 3. Restore into a scratch database and check the row counts.
createdb restore_test
psql restore_test < dump.sql
psql restore_test -c 'SELECT count(*) FROM "Clinic";'
```

Record the drill's date in the clinic runbook. An untested backup is not a backup.

## 8. Rollback

Coolify keeps previous deployments — redeploy the prior build. The schema is
synced with `prisma db push`, which is additive in normal use; a change that drops
a column needs a manual plan and a fresh backup taken first.

---

## Local sanity check

The stack can be brought up locally with Docker before touching the server:

```bash
cp .env.example .env    # fill in POSTGRES_PASSWORD, BETTER_AUTH_SECRET, BACKUP_PASSPHRASE
docker compose up --build
```

`web` is then on `http://localhost:8080` (override with `WEB_PORT`).
