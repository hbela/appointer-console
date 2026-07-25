# Appointer Console

Internal, operator-only control plane for the dental AI-receptionist business. Each customer
clinic runs as its own isolated stack (own domain, Postgres, encryption key and Retell
agent, built from the `sunshine-dental` repo's `main` branch); this app is where the fleet is
watched and the business is run — fleet health at a glance, Stripe subscriptions synced
automatically, and every clinic tracked from lead to go-live.

It **observes**: it polls each stack's public `/api/health` and stores no patient data and no
tenant credentials. It does not provision infrastructure.

React + Fastify + Prisma/Postgres + Stripe, deployed at `console.appointer.hu`.

📄 **Start here: [docs/PRD.md](docs/PRD.md)** — scope, data model, screens, monitoring and
billing specs, milestones. **Running it: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).**

📄 Also: **[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)** to run it locally,
**[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)** to ship it.

Status: **feature-complete (M1–M4 built)** — auth and operator management, Clinic CRUD
with lifecycle and the onboarding checklist, the health poller with incident tracking and
one-email-per-incident alerting (Resend), the fleet dashboard, Stripe billing (checkout +
portal links, webhook sync, invoices, MRR and exception lists), runtime settings and an
audit trail, plus the Docker stack with nightly encrypted backups.

**Not yet deployed** — `console.appointer.hu` still needs the Coolify resource created,
and the restore drill run, per [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
