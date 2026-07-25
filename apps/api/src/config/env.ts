import "dotenv/config";
import { z } from "zod";

/**
 * Validate and type the environment once, at boot. A missing or malformed
 * required var must fail loudly here rather than at the moment it is first used.
 */
const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().default(3001),

  DATABASE_URL: z.string().min(1),

  WEB_ORIGIN: z.string().url().default("http://localhost:5173"),
  BETTER_AUTH_URL: z.string().url().default("http://localhost:3001"),
  BETTER_AUTH_SECRET: z.string().min(16),
  BOOTSTRAP_OWNER_EMAIL: z.string().email().optional(),

  // Stripe (M3) — optional so the app boots without billing configured.
  // Prefer a restricted key (rk_) over a secret key (sk_).
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),

  // Plan ↔ price mapping. Products/prices are created in the Stripe Dashboard;
  // these ids are validated against Stripe at boot.
  STRIPE_PRICE_STARTER_MONTHLY: z.string().optional(),
  STRIPE_PRICE_STARTER_ANNUAL: z.string().optional(),
  STRIPE_PRICE_PROFESSIONAL_MONTHLY: z.string().optional(),
  STRIPE_PRICE_PROFESSIONAL_ANNUAL: z.string().optional(),
  STRIPE_PRICE_MULTI_LOCATION_MONTHLY: z.string().optional(),
  STRIPE_PRICE_MULTI_LOCATION_ANNUAL: z.string().optional(),
  STRIPE_PRICE_PILOT_MONTHLY: z.string().optional(),
  STRIPE_PRICE_SETUP_FEE: z.string().optional(),

  SENTRY_DSN: z.string().optional(),

  // Alerts (M2). Email is sent via Resend; the webhook relay is optional.
  RESEND_API_KEY: z.string().optional(),
  ALERT_EMAIL_FROM: z.string().default("Appointer Console <onboarding@resend.dev>"),
  ALERT_EMAIL_TO: z.string().email().optional(),
  ALERT_WEBHOOK_URL: z.string().url().optional(),

  // Health poller (M2).
  HEALTH_POLL_MINUTES: z.coerce.number().default(5),
  HEALTH_RETENTION_DAYS: z.coerce.number().default(90),
});

// Treat empty-string env vars (common in .env files) as unset, so `.optional()`
// and `.default()` behave as intended rather than failing validation on "".
const cleanedEnv = Object.fromEntries(
  Object.entries(process.env).filter(([, v]) => v !== ""),
);

const parsed = envSchema.safeParse(cleanedEnv);

if (!parsed.success) {
  console.error("❌ Invalid environment configuration:");
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export type Env = typeof env;

export const isProd = env.NODE_ENV === "production";
