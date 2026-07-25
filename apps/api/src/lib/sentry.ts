import * as Sentry from "@sentry/node";
import { env, isProd } from "../config/env.js";

/**
 * Initialise Sentry as early as possible. No-op when SENTRY_DSN is unset so local
 * development and M1/M2 run without it.
 */
export function initSentry(): void {
  if (!env.SENTRY_DSN) return;
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.NODE_ENV,
    tracesSampleRate: isProd ? 0.1 : 1.0,
  });
}

export { Sentry };
