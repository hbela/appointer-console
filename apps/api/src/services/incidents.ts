import type { Clinic, HealthCheck } from "@prisma/client";
import { HealthOutcome, IncidentKind } from "@appointer/shared";
import { prisma } from "../lib/prisma.js";
import { notifyIncidentOpened, notifyIncidentClosed } from "../lib/alerts.js";

/** Open an incident after this many consecutive non-OK checks (PRD §7.3). */
export const FAILURE_THRESHOLD = 3;

/** A continuously LOCKED stack opens an incident after this long. */
export const LOCKED_GRACE_MS = 15 * 60 * 1000;

/** Which incident kind a failing outcome belongs to. */
export function incidentKindFor(outcome: HealthOutcome): IncidentKind | null {
  switch (outcome) {
    case HealthOutcome.LOCKED:
      return IncidentKind.LOCKED;
    case HealthOutcome.DB_DOWN:
      return IncidentKind.DB_DOWN;
    case HealthOutcome.HTTP_ERROR:
    case HealthOutcome.UNREACHABLE:
      return IncidentKind.DOWN;
    default:
      return null;
  }
}

/**
 * How long the clinic has been continuously LOCKED, in ms. Measured from the most
 * recent non-LOCKED check; if every recorded check is LOCKED, from the earliest.
 */
async function lockedForMs(clinicId: string, now: Date): Promise<number> {
  const lastNonLocked = await prisma.healthCheck.findFirst({
    where: { clinicId, outcome: { not: HealthOutcome.LOCKED } },
    orderBy: { checkedAt: "desc" },
    select: { checkedAt: true },
  });

  const since =
    lastNonLocked?.checkedAt ??
    (
      await prisma.healthCheck.findFirst({
        where: { clinicId, outcome: HealthOutcome.LOCKED },
        orderBy: { checkedAt: "asc" },
        select: { checkedAt: true },
      })
    )?.checkedAt;

  if (!since) return 0;
  return now.getTime() - since.getTime();
}

/**
 * Decide whether this check opens or closes an incident, and fire exactly one
 * notification per transition. Alerts never repeat per poll — an already-open
 * incident of the same kind is left alone.
 */
export async function evaluateIncident(
  clinic: Clinic,
  check: HealthCheck,
  consecutiveFailures: number,
): Promise<void> {
  const openIncident = await prisma.incident.findFirst({
    where: { clinicId: clinic.id, closedAt: null },
    orderBy: { openedAt: "desc" },
  });

  // ── Recovery: the first OK closes whatever is open ──────────────────────────
  if (check.outcome === HealthOutcome.OK) {
    if (openIncident) {
      const closed = await prisma.incident.update({
        where: { id: openIncident.id },
        data: { closedAt: new Date(), lastOutcome: check.outcome },
      });
      await notifyIncidentClosed(clinic, closed);
    }
    return;
  }

  const kind = incidentKindFor(check.outcome);
  if (!kind) return;

  // Already tracking this outage — record the latest outcome, stay quiet.
  if (openIncident) {
    if (openIncident.lastOutcome !== check.outcome || openIncident.kind !== kind) {
      await prisma.incident.update({
        where: { id: openIncident.id },
        data: { lastOutcome: check.outcome },
      });
    }
    return;
  }

  // ── Should a new incident open? ─────────────────────────────────────────────
  const shouldOpen =
    check.outcome === HealthOutcome.LOCKED
      ? (await lockedForMs(clinic.id, check.checkedAt)) >= LOCKED_GRACE_MS
      : consecutiveFailures >= FAILURE_THRESHOLD;

  if (!shouldOpen) return;

  const incident = await prisma.incident.create({
    data: {
      clinicId: clinic.id,
      kind,
      lastOutcome: check.outcome,
      openedAt: new Date(),
      notifiedAt: new Date(),
    },
  });

  await notifyIncidentOpened(clinic, incident);
}
