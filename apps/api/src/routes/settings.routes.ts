import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { audit } from "../lib/audit.js";
import { getSettings, updateSettings, settingsSchema } from "../lib/settings.js";
import { mailerConfigured } from "../lib/mailer.js";
import { stripeEnabled, isLiveKey } from "../lib/stripe.js";
import { env } from "../config/env.js";

/**
 * Settings (PRD §6.7) and the audit trail. Reads are open to any operator; writes
 * are OWNER-only.
 */
export default async function settingsRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    "/api/settings",
    { preHandler: app.requireAuth, schema: { tags: ["settings"] } },
    async () => {
      const settings = await getSettings(true);
      return {
        settings,
        // Read-only facts about how the process is configured, so the operator can
        // see why something is disabled without shell access. No secrets.
        environment: {
          nodeEnv: env.NODE_ENV,
          webOrigin: env.WEB_ORIGIN,
          mailerConfigured,
          alertEmailFrom: env.ALERT_EMAIL_FROM,
          stripeEnabled,
          stripeLiveMode: stripeEnabled ? isLiveKey() : false,
          stripeWebhookConfigured: Boolean(env.STRIPE_WEBHOOK_SECRET),
          sentryConfigured: Boolean(env.SENTRY_DSN),
        },
      };
    },
  );

  r.patch(
    "/api/settings",
    {
      preHandler: app.requireOwner,
      schema: { tags: ["settings"], body: settingsSchema.partial() },
    },
    async (req) => {
      const settings = await updateSettings(req.body, req.user!.id);
      await audit({
        actorId: req.user!.id,
        action: "settings.update",
        entity: "Setting",
        meta: { fields: Object.keys(req.body) },
      });
      return { settings };
    },
  );

  // ── Audit trail ────────────────────────────────────────────────────────────
  r.get(
    "/api/audit",
    {
      preHandler: app.requireAuth,
      schema: {
        tags: ["settings"],
        querystring: z.object({
          entity: z.string().optional(),
          entityId: z.string().optional(),
          limit: z.coerce.number().min(1).max(200).default(50),
        }),
      },
    },
    async (req) => {
      const entries = await prisma.auditLog.findMany({
        where: {
          ...(req.query.entity ? { entity: req.query.entity } : {}),
          ...(req.query.entityId ? { entityId: req.query.entityId } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: req.query.limit,
        include: { actor: { select: { id: true, name: true, email: true } } },
      });
      return { entries };
    },
  );

  // ── Stripe webhook health, surfaced in Settings (PRD §8.4) ─────────────────
  r.get(
    "/api/settings/stripe-events",
    { preHandler: app.requireAuth, schema: { tags: ["settings"] } },
    async () => {
      const [recent, failed] = await Promise.all([
        prisma.stripeEvent.findMany({
          orderBy: { receivedAt: "desc" },
          take: 10,
        }),
        prisma.stripeEvent.findMany({
          where: { error: { not: null } },
          orderBy: { receivedAt: "desc" },
          take: 10,
        }),
      ]);
      return { recent, failed };
    },
  );
}
