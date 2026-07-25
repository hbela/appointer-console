import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import {
  billingIntervalSchema,
  planSchema,
  REVENUE_STATUSES,
  SubscriptionStatus,
} from "@appointer/shared";
import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";
import { audit } from "../lib/audit.js";
import { getStripe, stripeEnabled } from "../lib/stripe.js";
import { notDeleted } from "../lib/clinic-service.js";
import { priceIdFor, SETUP_FEE_PRICE_ID, validatePrices } from "../config/plans.js";
import { resyncClinic, resyncAll } from "../services/billing-sync.js";

const idParam = z.object({ id: z.string() });

/** Sessions are tagged so Checkout studio can attribute them (8 random letters). */
function integrationIdentifier(): string {
  const suffix = randomBytes(8)
    .toString("base64")
    .replace(/[^a-zA-Z]/g, "")
    .slice(0, 8)
    .padEnd(8, "x");
  return `appointer-console-${suffix}`;
}

export default async function billingRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();

  const requireStripe = async (_req: unknown, reply: { serviceUnavailable: (m: string) => unknown }) => {
    if (!stripeEnabled) {
      return reply.serviceUnavailable(
        "Stripe is not configured — set STRIPE_SECRET_KEY.",
      );
    }
  };

  // ── Create checkout link (OWNER) ──────────────────────────────────────────
  r.post(
    "/api/clinics/:id/billing/checkout",
    {
      preHandler: [app.requireOwner, requireStripe],
      schema: {
        tags: ["billing"],
        params: idParam,
        body: z.object({
          plan: planSchema,
          interval: billingIntervalSchema.default("month"),
          includeSetupFee: z.boolean().default(false),
          trialDays: z.number().int().min(0).max(90).optional(),
        }),
      },
    },
    async (req, reply) => {
      const clinic = await prisma.clinic.findFirst({
        where: { id: req.params.id, ...notDeleted },
        include: { subscription: true },
      });
      if (!clinic) return reply.notFound("Clinic not found");

      const priceId = priceIdFor(req.body.plan, req.body.interval);
      if (!priceId) {
        return reply.badRequest(
          `No Stripe price configured for ${req.body.plan}/${req.body.interval}`,
        );
      }

      const lineItems: Array<{ price: string; quantity: number }> = [
        { price: priceId, quantity: 1 },
      ];
      if (req.body.includeSetupFee) {
        if (!SETUP_FEE_PRICE_ID) {
          return reply.badRequest("No setup-fee price is configured");
        }
        lineItems.push({ price: SETUP_FEE_PRICE_ID, quantity: 1 });
      }

      const customerId = clinic.subscription?.stripeCustomerId ?? undefined;

      const session = await getStripe().checkout.sessions.create({
        mode: "subscription",
        line_items: lineItems,
        client_reference_id: clinic.id,
        // Reuse the Stripe customer when we know it, else prefill the email.
        ...(customerId
          ? { customer: customerId }
          : clinic.ownerEmail
            ? { customer_email: clinic.ownerEmail }
            : {}),
        metadata: { clinicId: clinic.id, clinicSlug: clinic.slug },
        subscription_data: {
          metadata: { clinicId: clinic.id, clinicSlug: clinic.slug },
          ...(req.body.trialDays ? { trial_period_days: req.body.trialDays } : {}),
        },
        success_url: `${env.WEB_ORIGIN}/clinics/${clinic.id}?checkout=success`,
        cancel_url: `${env.WEB_ORIGIN}/clinics/${clinic.id}?checkout=cancelled`,
        integration_identifier: integrationIdentifier(),
        // NOTE: payment_method_types is deliberately omitted so Stripe serves
        // dynamic payment methods configured in the Dashboard.
      });

      await audit({
        actorId: req.user!.id,
        action: "billing.checkout_link",
        entity: "Clinic",
        entityId: clinic.id,
        meta: { plan: req.body.plan, interval: req.body.interval, sessionId: session.id },
      });

      return { url: session.url, sessionId: session.id, expiresAt: session.expires_at };
    },
  );

  // ── Billing portal link (OWNER) ───────────────────────────────────────────
  r.post(
    "/api/clinics/:id/billing/portal",
    {
      preHandler: [app.requireOwner, requireStripe],
      schema: { tags: ["billing"], params: idParam },
    },
    async (req, reply) => {
      const sub = await prisma.subscription.findUnique({
        where: { clinicId: req.params.id },
      });
      if (!sub?.stripeCustomerId) {
        return reply.badRequest(
          "This clinic has no Stripe customer yet — send a checkout link first.",
        );
      }

      const session = await getStripe().billingPortal.sessions.create({
        customer: sub.stripeCustomerId,
        return_url: `${env.WEB_ORIGIN}/clinics/${req.params.id}`,
      });

      await audit({
        actorId: req.user!.id,
        action: "billing.portal_link",
        entity: "Clinic",
        entityId: req.params.id,
      });

      return { url: session.url };
    },
  );

  // ── Resync one clinic (OWNER) ─────────────────────────────────────────────
  r.post(
    "/api/clinics/:id/billing/resync",
    {
      preHandler: [app.requireOwner, requireStripe],
      schema: { tags: ["billing"], params: idParam },
    },
    async (req) => {
      const result = await resyncClinic(req.params.id);
      await audit({
        actorId: req.user!.id,
        action: "billing.resync",
        entity: "Clinic",
        entityId: req.params.id,
        meta: result,
      });
      return result;
    },
  );

  // ── Resync everything (OWNER) ─────────────────────────────────────────────
  r.post(
    "/api/billing/resync",
    { preHandler: [app.requireOwner, requireStripe], schema: { tags: ["billing"] } },
    async (req) => {
      const result = await resyncAll();
      await audit({
        actorId: req.user!.id,
        action: "billing.resync_all",
        entity: "Subscription",
        meta: result,
      });
      return result;
    },
  );

  // ── Subscriptions table ───────────────────────────────────────────────────
  r.get(
    "/api/subscriptions",
    { preHandler: app.requireAuth, schema: { tags: ["billing"] } },
    async () => {
      const subscriptions = await prisma.subscription.findMany({
        include: {
          clinic: {
            select: { id: true, slug: true, displayName: true, status: true },
          },
        },
        orderBy: { mrrCents: "desc" },
      });
      return { subscriptions };
    },
  );

  // ── Billing summary + the three exception lists (PRD §6.6) ────────────────
  r.get(
    "/api/billing/summary",
    { preHandler: app.requireAuth, schema: { tags: ["billing"] } },
    async () => {
      const clinicSelect = {
        select: { id: true, slug: true, displayName: true, status: true },
      };

      const inSevenDays = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      const [all, pastDue, trialEnding, cancelling, recentInvoices] =
        await Promise.all([
          prisma.subscription.findMany({ include: { clinic: clinicSelect } }),
          prisma.subscription.findMany({
            where: {
              status: {
                in: [SubscriptionStatus.past_due, SubscriptionStatus.unpaid],
              },
            },
            include: { clinic: clinicSelect },
          }),
          prisma.subscription.findMany({
            where: {
              status: SubscriptionStatus.trialing,
              trialEndsAt: { not: null, lte: inSevenDays },
            },
            include: { clinic: clinicSelect },
            orderBy: { trialEndsAt: "asc" },
          }),
          prisma.subscription.findMany({
            where: { cancelAtPeriodEnd: true, status: { not: SubscriptionStatus.canceled } },
            include: { clinic: clinicSelect },
            orderBy: { currentPeriodEnd: "asc" },
          }),
          prisma.invoice.findMany({
            orderBy: { createdAt: "desc" },
            take: 20,
            include: { clinic: clinicSelect },
          }),
        ]);

      const revenue = all.filter((s) => REVENUE_STATUSES.includes(s.status));
      const mrrCents = revenue.reduce((sum, s) => sum + s.mrrCents, 0);

      return {
        totals: {
          mrrCents,
          arrCents: mrrCents * 12,
          activeCount: all.filter((s) => s.status === SubscriptionStatus.active).length,
          trialingCount: all.filter((s) => s.status === SubscriptionStatus.trialing)
            .length,
        },
        exceptions: { pastDue, trialEnding, cancelling },
        recentInvoices,
      };
    },
  );

  // ── Clinic billing detail: mirror + invoices ──────────────────────────────
  r.get(
    "/api/clinics/:id/billing",
    { preHandler: app.requireAuth, schema: { tags: ["billing"], params: idParam } },
    async (req) => {
      const [subscription, invoices] = await Promise.all([
        prisma.subscription.findUnique({ where: { clinicId: req.params.id } }),
        prisma.invoice.findMany({
          where: { clinicId: req.params.id },
          orderBy: { createdAt: "desc" },
          take: 20,
        }),
      ]);
      return { subscription, invoices, stripeEnabled };
    },
  );

  // ── Price config validity (Settings, PRD §6.7) ────────────────────────────
  r.get(
    "/api/billing/prices",
    { preHandler: app.requireAuth, schema: { tags: ["billing"] } },
    async () => ({ stripeEnabled, prices: await validatePrices() }),
  );
}
