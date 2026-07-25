import type { Clinic } from "@prisma/client";
import {
  HealthOutcome,
  interpretHealth,
  tenantHealthSchema,
  type TenantHealth,
} from "@appointer/shared";

export interface ProbeResult {
  outcome: HealthOutcome;
  httpStatus: number | null;
  db: string | null;
  encryption: string | null;
  keyFingerprint: string | null;
  latencyMs: number;
  error: string | null;
}

const PROBE_TIMEOUT_MS = 5000;

/**
 * GET the clinic's public /api/health with a hard 5s timeout, and normalise the
 * response into an outcome (PRD §7.1–7.2). Never throws: a failure to reach the
 * stack IS the measurement.
 */
export async function probeClinic(clinic: Clinic): Promise<ProbeResult> {
  const started = Date.now();

  if (!clinic.healthUrl) {
    return {
      outcome: HealthOutcome.UNREACHABLE,
      httpStatus: null,
      db: null,
      encryption: null,
      keyFingerprint: null,
      latencyMs: 0,
      error: "No healthUrl configured",
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);

  try {
    const res = await fetch(clinic.healthUrl, {
      method: "GET",
      signal: controller.signal,
      headers: { accept: "application/json" },
      redirect: "follow",
    });

    let body: TenantHealth | null = null;
    try {
      const parsed = tenantHealthSchema.safeParse(await res.json());
      if (parsed.success) body = parsed.data;
    } catch {
      // Non-JSON or malformed body — the status code still decides the outcome.
    }

    return {
      outcome: interpretHealth(res.status, body),
      httpStatus: res.status,
      db: body?.db ?? null,
      encryption: body?.encryption ?? null,
      keyFingerprint: body?.keyFingerprint ?? null,
      latencyMs: Date.now() - started,
      error: null,
    };
  } catch (err) {
    // Timeout, DNS, TLS, connection refused — no response at all.
    const message =
      err instanceof Error
        ? err.name === "AbortError"
          ? `Timeout after ${PROBE_TIMEOUT_MS}ms`
          : err.message
        : "Unknown error";
    return {
      outcome: interpretHealth(null, null),
      httpStatus: null,
      db: null,
      encryption: null,
      keyFingerprint: null,
      latencyMs: Date.now() - started,
      error: message,
    };
  } finally {
    clearTimeout(timer);
  }
}
