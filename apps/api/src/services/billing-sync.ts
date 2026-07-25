import type Stripe from "stripe";
import {
  BillingInterval,
  SubscriptionStatus,
  type Plan as PlanT,
} from "@appointer/shared";
import { prisma } from "../lib/prisma.js";
import { getStripe } from "../lib/stripe.js";
import { planForPriceId } from "../config/plans.js";

/**
 * Writes the local mirror of Stripe billing state (PRD §5.2, §8.4). Stripe is
 * always the source of truth — nothing here ever writes back to Stripe.
 */

/** Monthly price, or annual ÷ 12. Setup fees are excluded (one-off). */
export function computeMrrCents(
  unitAmountCents: number | null,
  interval: string | null,
): number {
  if (!unitAmountCents) return 0;
  if (interval === "year") return Math.round(unitAmountCents / 12);
  if (interval === "month") return unitAmountCents;
  return 0;
}

function toDate(seconds: number | null | undefined): Date | null {
  return seconds ? new Date(seconds * 1000) : null;
}

/** The recurring item on a subscription (we bill one plan per clinic). */
function primaryItem(sub: Stripe.Subscription): Stripe.SubscriptionItem | undefined {
  return sub.items.data[0];
}

/**
 * Resolve which clinic a Stripe subscription belongs to: by stored customer id,
 * by an existing mirror row, or by the slug/clinicId stamped in metadata.
 */
async function resolveClinicId(
  sub: Stripe.Subscription,
): Promise<string | null> {
  const metaClinicId = sub.metadata?.clinicId;
  if (metaClinicId) return metaClinicId;

  const slug = sub.metadata?.clinicSlug as string | undefined;
  if (slug) {
    const bySlug = await prisma.clinic.findUnique({ where: { slug } });
    if (bySlug) return bySlug.id;
  }

  const existing = await prisma.subscription.findFirst({
    where: {
      OR: [
        { stripeSubscriptionId: sub.id },
        {
          stripeCustomerId:
            typeof sub.customer === "string" ? sub.customer : sub.customer.id,
        },
      ],
    },
  });
  return existing?.clinicId ?? null;
}

/** Upsert the mirror row for a Stripe subscription. Returns the clinic id, if known. */
export async function syncSubscription(
  sub: Stripe.Subscription,
  clinicIdHint?: string,
): Promise<string | null> {
  const clinicId = clinicIdHint ?? (await resolveClinicId(sub));
  if (!clinicId) {
    console.warn(
      `Stripe subscription ${sub.id} could not be matched to a clinic — skipping mirror.`,
    );
    return null;
  }

  const item = primaryItem(sub);
  const price = item?.price;
  const interval = price?.recurring?.interval ?? null;
  const unitAmountCents = price?.unit_amount ?? null;
  const plan: PlanT = planForPriceId(price?.id);

  // `current_period_end` lives on the subscription item in recent API versions.
  const periodEnd =
    toDate((item as { current_period_end?: number } | undefined)?.current_period_end) ??
    toDate((sub as unknown as { current_period_end?: number }).current_period_end);

  const data = {
    stripeCustomerId:
      typeof sub.customer === "string" ? sub.customer : sub.customer.id,
    stripeSubscriptionId: sub.id,
    stripePriceId: price?.id ?? null,
    plan,
    status: sub.status as SubscriptionStatus,
    interval:
      interval === "month"
        ? BillingInterval.month
        : interval === "year"
          ? BillingInterval.year
          : null,
    unitAmountCents,
    currency: price?.currency ?? "eur",
    mrrCents: computeMrrCents(unitAmountCents, interval),
    currentPeriodEnd: periodEnd,
    cancelAtPeriodEnd: sub.cancel_at_period_end,
    trialEndsAt: toDate(sub.trial_end),
    syncedAt: new Date(),
  };

  await prisma.subscription.upsert({
    where: { clinicId },
    create: { clinicId, ...data },
    update: data,
  });

  return clinicId;
}

/** Map a clinic slug to its id, if it exists. */
async function clinicIdForSlug(slug: string | undefined): Promise<string | null> {
  if (!slug) return null;
  const clinic = await prisma.clinic.findUnique({ where: { slug } });
  return clinic?.id ?? null;
}

/**
 * Resolve the clinic an invoice belongs to. Stripe does not guarantee event
 * ordering — `invoice.paid` routinely arrives before
 * `customer.subscription.created`, so the local mirror may not exist yet. Fall
 * back through the metadata we stamp on the subscription and the customer.
 */
async function resolveClinicIdForInvoice(
  invoice: Stripe.Invoice,
): Promise<string | null> {
  const customerId =
    typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id;

  if (customerId) {
    const mirror = await prisma.subscription.findFirst({
      where: { stripeCustomerId: customerId },
    });
    if (mirror) return mirror.clinicId;
  }

  const fromInvoiceMeta =
    invoice.metadata?.clinicId ?? (await clinicIdForSlug(invoice.metadata?.clinicSlug));
  if (fromInvoiceMeta) return fromInvoiceMeta;

  const subRef = (invoice as unknown as { subscription?: string | { id: string } })
    .subscription;
  if (subRef) {
    const subId = typeof subRef === "string" ? subRef : subRef.id;
    try {
      const sub = await getStripe().subscriptions.retrieve(subId);
      const fromSub =
        sub.metadata?.clinicId ?? (await clinicIdForSlug(sub.metadata?.clinicSlug));
      if (fromSub) return fromSub;
    } catch {
      // Fall through to the customer lookup.
    }
  }

  if (customerId) {
    try {
      const customer = await getStripe().customers.retrieve(customerId);
      if (!customer.deleted) {
        const fromCustomer =
          customer.metadata?.clinicId ??
          (await clinicIdForSlug(customer.metadata?.clinicSlug));
        if (fromCustomer) return fromCustomer;
      }
    } catch {
      // Nothing else to try.
    }
  }

  return null;
}

/** Upsert an invoice row from a Stripe invoice (PRD §5.3). */
export async function syncInvoice(
  invoice: Stripe.Invoice,
): Promise<string | null> {
  if (!invoice.id) return null;

  const resolved = await resolveClinicIdForInvoice(invoice);
  // Guard against a stale id pointing at a clinic that no longer exists.
  const clinicId = resolved
    ? (await prisma.clinic.findUnique({ where: { id: resolved }, select: { id: true } }))
        ?.id ?? null
    : null;

  if (!clinicId) {
    console.warn(`Stripe invoice ${invoice.id} has no matching clinic — skipping.`);
    return null;
  }

  const data = {
    clinicId,
    amountDueCents: invoice.amount_due ?? 0,
    amountPaidCents: invoice.amount_paid ?? 0,
    currency: invoice.currency ?? "eur",
    status: invoice.status ?? "draft",
    hostedInvoiceUrl: invoice.hosted_invoice_url ?? null,
    periodStart: toDate(invoice.period_start),
    periodEnd: toDate(invoice.period_end),
    dueDate: toDate(invoice.due_date),
    paidAt:
      invoice.status === "paid"
        ? toDate(invoice.status_transitions?.paid_at) ?? new Date()
        : null,
    attemptCount: invoice.attempt_count ?? 0,
  };

  await prisma.invoice.upsert({
    where: { stripeInvoiceId: invoice.id },
    create: { stripeInvoiceId: invoice.id, ...data },
    update: data,
  });

  return clinicId;
}

/**
 * Refetch a clinic's subscriptions and invoices straight from Stripe — the escape
 * hatch for missed webhooks (PRD §8.4).
 */
export async function resyncClinic(clinicId: string): Promise<{
  subscriptions: number;
  invoices: number;
}> {
  const stripe = getStripe();
  const mirror = await prisma.subscription.findUnique({ where: { clinicId } });
  const customerId = mirror?.stripeCustomerId;

  if (!customerId) return { subscriptions: 0, invoices: 0 };

  const subs = await stripe.subscriptions.list({
    customer: customerId,
    status: "all",
    limit: 10,
  });
  // Newest first so the mirror ends up holding the current subscription.
  const ordered = [...subs.data].sort((a, b) => a.created - b.created);
  for (const sub of ordered) {
    await syncSubscription(sub, clinicId);
  }

  const invoices = await stripe.invoices.list({ customer: customerId, limit: 50 });
  for (const invoice of invoices.data) {
    await syncInvoice(invoice);
  }

  return { subscriptions: subs.data.length, invoices: invoices.data.length };
}

/** Global resync across every clinic that has a Stripe customer. */
export async function resyncAll(): Promise<{ clinics: number }> {
  const mirrors = await prisma.subscription.findMany({
    where: { stripeCustomerId: { not: null } },
    select: { clinicId: true },
  });
  for (const m of mirrors) {
    try {
      await resyncClinic(m.clinicId);
    } catch (err) {
      console.error(`Resync failed for clinic ${m.clinicId}`, err);
    }
  }
  return { clinics: mirrors.length };
}
