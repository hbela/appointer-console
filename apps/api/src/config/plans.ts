import { Plan, BillingInterval, type Plan as PlanT } from "@appointer/shared";
import { env } from "./env.js";
import { getStripe, stripeEnabled } from "../lib/stripe.js";

/**
 * Plan ↔ Stripe price mapping (PRD §8.1). Products and prices are created in the
 * Stripe Dashboard, never from code; this file only records which price id backs
 * which plan, and is validated against Stripe at boot — a stale price id must fail
 * loudly here, not at the moment a customer clicks Pay.
 *
 * One Stripe Product per plan (Starter, Professional, …), with monthly and annual
 * Prices attached to that product as billing variants.
 */

export interface PlanPrices {
  month?: string;
  year?: string;
}

export const PLAN_PRICES: Record<PlanT, PlanPrices> = {
  [Plan.STARTER]: {
    month: env.STRIPE_PRICE_STARTER_MONTHLY,
    year: env.STRIPE_PRICE_STARTER_ANNUAL,
  },
  [Plan.PROFESSIONAL]: {
    month: env.STRIPE_PRICE_PROFESSIONAL_MONTHLY,
    year: env.STRIPE_PRICE_PROFESSIONAL_ANNUAL,
  },
  [Plan.MULTI_LOCATION]: {
    month: env.STRIPE_PRICE_MULTI_LOCATION_MONTHLY,
    year: env.STRIPE_PRICE_MULTI_LOCATION_ANNUAL,
  },
  [Plan.PILOT]: {
    month: env.STRIPE_PRICE_PILOT_MONTHLY,
  },
  [Plan.NONE]: {},
};

/** One-off setup fee, added as a second Checkout line item and waivable. */
export const SETUP_FEE_PRICE_ID = env.STRIPE_PRICE_SETUP_FEE;

export function priceIdFor(
  plan: PlanT,
  interval: BillingInterval,
): string | undefined {
  return PLAN_PRICES[plan][interval];
}

/** Reverse lookup: which plan does this Stripe price belong to? */
export function planForPriceId(priceId: string | null | undefined): PlanT {
  if (!priceId) return Plan.NONE;
  for (const [plan, prices] of Object.entries(PLAN_PRICES) as [PlanT, PlanPrices][]) {
    if (prices.month === priceId || prices.year === priceId) return plan;
  }
  return Plan.NONE;
}

export interface PriceValidation {
  plan: PlanT;
  interval: BillingInterval | "one_time";
  priceId: string;
  ok: boolean;
  active?: boolean;
  unitAmountCents?: number | null;
  currency?: string;
  recurringInterval?: string | null;
  error?: string;
}

function configuredPrices(): Array<{
  plan: PlanT;
  interval: BillingInterval | "one_time";
  priceId: string;
}> {
  const out: Array<{
    plan: PlanT;
    interval: BillingInterval | "one_time";
    priceId: string;
  }> = [];
  for (const [plan, prices] of Object.entries(PLAN_PRICES) as [PlanT, PlanPrices][]) {
    if (prices.month) out.push({ plan, interval: BillingInterval.month, priceId: prices.month });
    if (prices.year) out.push({ plan, interval: BillingInterval.year, priceId: prices.year });
  }
  if (SETUP_FEE_PRICE_ID) {
    out.push({ plan: Plan.NONE, interval: "one_time", priceId: SETUP_FEE_PRICE_ID });
  }
  return out;
}

/**
 * Fetch every configured price from Stripe and report which resolve. Surfaced in
 * Settings (PRD §6.7) and logged at boot.
 */
export async function validatePrices(): Promise<PriceValidation[]> {
  if (!stripeEnabled) return [];
  const stripe = getStripe();

  return Promise.all(
    configuredPrices().map(async ({ plan, interval, priceId }) => {
      try {
        const price = await stripe.prices.retrieve(priceId);
        return {
          plan,
          interval,
          priceId,
          ok: price.active,
          active: price.active,
          unitAmountCents: price.unit_amount,
          currency: price.currency,
          recurringInterval: price.recurring?.interval ?? null,
        };
      } catch (err) {
        return {
          plan,
          interval,
          priceId,
          ok: false,
          error: err instanceof Error ? err.message : "Unknown error",
        };
      }
    }),
  );
}

/** Boot-time check: log loudly if a configured price id does not resolve. */
export async function assertPricesAtBoot(log: {
  info: (msg: string) => void;
  warn: (msg: string) => void;
}): Promise<void> {
  if (!stripeEnabled) {
    log.warn("Stripe is not configured — billing features are disabled.");
    return;
  }
  const results = await validatePrices();
  if (results.length === 0) {
    log.warn("Stripe is configured but no plan price IDs are set.");
    return;
  }
  const bad = results.filter((r) => !r.ok);
  for (const r of bad) {
    log.warn(
      `Stripe price for ${r.plan}/${r.interval} (${r.priceId}) is invalid: ${r.error ?? "inactive"}`,
    );
  }
  log.info(
    `Stripe price config validated: ${results.length - bad.length}/${results.length} OK`,
  );
}
