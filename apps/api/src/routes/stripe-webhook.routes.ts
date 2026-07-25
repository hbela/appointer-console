import type { FastifyInstance } from "fastify";
import type Stripe from "stripe";
import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";
import { getStripe, stripeEnabled } from "../lib/stripe.js";
import { syncSubscription, syncInvoice } from "../services/billing-sync.js";

/**
 * POST /api/stripe/webhook (PRD §8.4).
 *
 * Unauthenticated by design — trust comes from the signature, not a session. The
 * raw body is required for signature verification, so JSON parsing is disabled on
 * this route only. Idempotent via StripeEvent: an event id already present is
 * acknowledged and skipped. Handler failures return 500 so Stripe retries.
 */
export default async function stripeWebhookRoutes(app: FastifyInstance) {
  // Raw body for this route only; the rest of the API keeps normal JSON parsing.
  app.addContentTypeParser(
    "application/json",
    { parseAs: "buffer" },
    (req, body, done) => {
      if (req.routeOptions?.url === "/api/stripe/webhook") {
        done(null, body);
        return;
      }
      try {
        done(null, JSON.parse(body.toString("utf8")));
      } catch (err) {
        done(err as Error, undefined);
      }
    },
  );

  app.post("/api/stripe/webhook", async (req, reply) => {
    if (!stripeEnabled || !env.STRIPE_WEBHOOK_SECRET) {
      return reply.status(503).send({ error: "Stripe is not configured" });
    }

    const signature = req.headers["stripe-signature"];
    if (typeof signature !== "string") {
      return reply.status(400).send({ error: "Missing stripe-signature header" });
    }

    let event: Stripe.Event;
    try {
      event = getStripe().webhooks.constructEvent(
        req.body as Buffer,
        signature,
        env.STRIPE_WEBHOOK_SECRET,
      );
    } catch (err) {
      req.log.warn({ err }, "Stripe webhook signature verification failed");
      return reply.status(400).send({ error: "Invalid signature" });
    }

    // Idempotency: skip anything we have already processed.
    const seen = await prisma.stripeEvent.findUnique({ where: { id: event.id } });
    if (seen?.processedAt) {
      return reply.send({ received: true, duplicate: true });
    }
    if (!seen) {
      await prisma.stripeEvent.create({
        data: { id: event.id, type: event.type },
      });
    }

    try {
      await handleEvent(event, req.log);
      await prisma.stripeEvent.update({
        where: { id: event.id },
        data: { processedAt: new Date(), error: null },
      });
      return reply.send({ received: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      await prisma.stripeEvent.update({
        where: { id: event.id },
        data: { error: message },
      });
      req.log.error({ err, eventType: event.type }, "Stripe webhook handler failed");
      // 500 so Stripe retries.
      return reply.status(500).send({ error: "Handler failed" });
    }
  });
}

type Logger = { info: (obj: unknown, msg?: string) => void };

async function handleEvent(event: Stripe.Event, log: Logger): Promise<void> {
  switch (event.type) {
    // Links customer + subscription to the clinic via client_reference_id.
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      const clinicId =
        session.client_reference_id ?? (session.metadata?.clinicId as string | undefined);
      if (!clinicId) {
        log.info({ sessionId: session.id }, "Checkout session has no clinic reference");
        return;
      }
      if (!session.subscription) return;

      const subscriptionId =
        typeof session.subscription === "string"
          ? session.subscription
          : session.subscription.id;

      const sub = await getStripe().subscriptions.retrieve(subscriptionId);
      await syncSubscription(sub, clinicId);
      return;
    }

    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      await syncSubscription(event.data.object as Stripe.Subscription);
      return;
    }

    case "invoice.paid":
    case "invoice.payment_failed": {
      const invoice = event.data.object as Stripe.Invoice;

      // Sync the subscription FIRST: Stripe does not guarantee event ordering, and
      // an invoice arriving before customer.subscription.created would otherwise
      // have no mirror row to match the clinic against.
      const subRef = (invoice as unknown as { subscription?: string | { id: string } })
        .subscription;
      if (subRef) {
        const id = typeof subRef === "string" ? subRef : subRef.id;
        const sub = await getStripe().subscriptions.retrieve(id);
        await syncSubscription(sub);
      }

      await syncInvoice(invoice);
      return;
    }

    default:
      // Unknown event types are acknowledged with 200 and ignored.
      return;
  }
}
