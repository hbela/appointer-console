import Stripe from "stripe";
import { env } from "../config/env.js";

/**
 * Stripe client. The key is read from the environment only — never hardcoded, and
 * never sent to the browser (Checkout and the Billing Portal are Stripe-hosted, so
 * no card data ever transits the console).
 *
 * Prefer a restricted API key (`rk_`) scoped to the resources this console touches:
 * Customers, Checkout Sessions, Subscriptions, Invoices, Billing Portal, Prices
 * (read). A secret key (`sk_`) works but grants far more than this app needs.
 */
export const stripeEnabled = Boolean(env.STRIPE_SECRET_KEY);

let client: Stripe | null = null;

export function getStripe(): Stripe {
  if (!env.STRIPE_SECRET_KEY) {
    throw new Error(
      "Stripe is not configured — set STRIPE_SECRET_KEY to enable billing features.",
    );
  }
  client ??= new Stripe(env.STRIPE_SECRET_KEY, {
    apiVersion: "2026-06-24.dahlia",
    appInfo: { name: "Appointer Console", version: "0.1.0" },
  });
  return client;
}

/** Stripe uses `sk_`/`rk_` prefixes; `_live_` marks a production key. */
export function isLiveKey(): boolean {
  return (env.STRIPE_SECRET_KEY ?? "").includes("_live_");
}
