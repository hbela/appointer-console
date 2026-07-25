import { z } from "zod";
import { HealthOutcome } from "./enums.js";

/**
 * The tenant stack's public /api/health contract (companion repo
 * `apps/api/src/routes/health.routes.ts`). Fields are loose on purpose — a
 * misbehaving or older stack must not crash the poller.
 */
export const tenantHealthSchema = z.object({
  status: z.string().optional(),
  db: z.string().optional(),
  encryption: z.string().optional(),
  keyFingerprint: z.string().optional(),
  time: z.string().optional(),
});
export type TenantHealth = z.infer<typeof tenantHealthSchema>;

/**
 * Map an HTTP result from a tenant /api/health into a normalised outcome.
 *
 * | Condition                                  | Outcome     |
 * |--------------------------------------------|-------------|
 * | 200, db: ok, encryption: unlocked          | OK          |
 * | 200, db: ok, encryption: locked            | LOCKED      |
 * | 503 or db: down                            | DB_DOWN     |
 * | other non-2xx                              | HTTP_ERROR  |
 * | timeout / DNS / TLS failure (no response)  | UNREACHABLE |
 */
export function interpretHealth(
  httpStatus: number | null,
  body: TenantHealth | null,
): HealthOutcome {
  // No response at all — timeout, DNS, TLS, connection refused.
  if (httpStatus === null) return HealthOutcome.UNREACHABLE;

  const db = body?.db?.toLowerCase();
  const encryption = body?.encryption?.toLowerCase();

  if (httpStatus === 503 || db === "down") return HealthOutcome.DB_DOWN;

  if (httpStatus >= 200 && httpStatus < 300) {
    if (db === "ok" && encryption === "unlocked") return HealthOutcome.OK;
    if (db === "ok" && encryption === "locked") return HealthOutcome.LOCKED;
    // 2xx but the body doesn't assert a healthy db — treat as an app error.
    return HealthOutcome.HTTP_ERROR;
  }

  return HealthOutcome.HTTP_ERROR;
}

/** An outcome that should count against a clinic's health (anything but OK). */
export function isFailing(outcome: HealthOutcome): boolean {
  return outcome !== HealthOutcome.OK;
}
