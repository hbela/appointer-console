import type { Clinic, HealthCheck } from "@prisma/client";
import { HealthOutcome, isFailing } from "@appointer/shared";
import { prisma } from "../lib/prisma.js";
import { getSettings } from "../lib/settings.js";
import { probeClinic } from "./health-probe.js";
import { evaluateIncident } from "./incidents.js";

/** Max clinics probed at once, so 20 stacks are not hit simultaneously. */
const CONCURRENCY = 5;
/** Random spread applied before each probe within a tick. */
const MAX_JITTER_MS = 2000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Probe one clinic, persist the measurement, update the denormalised fields the
 * dashboard reads, and evaluate incident transitions. Used by both the scheduled
 * poll and the manual "Check now" button.
 */
export async function checkClinic(
  clinic: Clinic,
  opts: { jitter?: boolean } = {},
): Promise<HealthCheck> {
  if (opts.jitter) await sleep(Math.random() * MAX_JITTER_MS);

  const result = await probeClinic(clinic);

  const consecutiveFailures = isFailing(result.outcome)
    ? clinic.consecutiveFailures + 1
    : 0;

  const [check] = await prisma.$transaction([
    prisma.healthCheck.create({
      data: {
        clinicId: clinic.id,
        outcome: result.outcome,
        httpStatus: result.httpStatus,
        db: result.db,
        encryption: result.encryption,
        keyFingerprint: result.keyFingerprint,
        latencyMs: result.latencyMs,
        error: result.error,
      },
    }),
    prisma.clinic.update({
      where: { id: clinic.id },
      data: {
        lastCheckAt: new Date(),
        lastStatus: result.outcome,
        consecutiveFailures,
      },
    }),
  ]);

  await evaluateIncident(clinic, check, consecutiveFailures);
  return check;
}

/** Clinics eligible for polling: monitoring on, a health URL, not deleted. */
export function pollableWhere() {
  return {
    monitoringEnabled: true,
    healthUrl: { not: null },
    deletedAt: null,
  } as const;
}

/** One poll tick across the whole fleet, with a bounded worker pool. */
export async function runPollCycle(): Promise<{ checked: number }> {
  const clinics = await prisma.clinic.findMany({ where: pollableWhere() });
  if (clinics.length === 0) return { checked: 0 };

  let cursor = 0;
  const worker = async () => {
    while (cursor < clinics.length) {
      const clinic = clinics[cursor++];
      if (!clinic) break;
      try {
        await checkClinic(clinic, { jitter: true });
      } catch (err) {
        console.error(`Health check failed for ${clinic.slug}`, err);
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, clinics.length) }, worker),
  );
  return { checked: clinics.length };
}

/**
 * Delete health checks older than the retention window (PRD §5.4). This is the
 * only table that grows without bound.
 */
export async function pruneHealthChecks(): Promise<number> {
  const { healthRetentionDays } = await getSettings();
  const cutoff = new Date(Date.now() - healthRetentionDays * 24 * 60 * 60 * 1000);
  const { count } = await prisma.healthCheck.deleteMany({
    where: { checkedAt: { lt: cutoff } },
  });
  return count;
}

let pollTimer: NodeJS.Timeout | null = null;
let pruneTimer: NodeJS.Timeout | null = null;
let stopped = false;

/**
 * Start the in-process scheduler. Single instance by design — this is a
 * one-container app; if it ever scales out, move to a locked cron row (PRD §7.1).
 *
 * The poll loop reschedules itself from the current settings after every tick, so
 * changing the interval in Settings takes effect without a redeploy.
 */
export function startScheduler(log: {
  info: (msg: string) => void;
  error: (obj: unknown, msg: string) => void;
}): void {
  stopped = false;

  const scheduleNext = async () => {
    if (stopped) return;
    const { healthPollMinutes } = await getSettings();
    pollTimer = setTimeout(() => void tick(), healthPollMinutes * 60 * 1000);
  };

  const tick = async () => {
    try {
      const { checked } = await runPollCycle();
      if (checked > 0) log.info(`Health poll complete: ${checked} clinic(s)`);
    } catch (err) {
      log.error(err, "Health poll cycle failed");
    } finally {
      await scheduleNext();
    }
  };

  // First cycle shortly after boot, then on the configured interval.
  pollTimer = setTimeout(() => void tick(), 5000);

  const prune = async () => {
    try {
      const removed = await pruneHealthChecks();
      if (removed > 0) log.info(`Pruned ${removed} health check(s) past retention`);
    } catch (err) {
      log.error(err, "Health check prune failed");
    }
  };
  setTimeout(() => void prune(), 30_000);
  pruneTimer = setInterval(() => void prune(), 24 * 60 * 60 * 1000);

  void getSettings().then((s) =>
    log.info(
      `Health poller started: every ${s.healthPollMinutes} min, retention ${s.healthRetentionDays} days`,
    ),
  );
}

export function stopScheduler(): void {
  stopped = true;
  if (pollTimer) clearTimeout(pollTimer);
  if (pruneTimer) clearInterval(pruneTimer);
  pollTimer = null;
  pruneTimer = null;
}

export { HealthOutcome };
