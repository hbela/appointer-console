import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { HealthOutcome, REVENUE_STATUSES } from "@appointer/shared";
import { prisma } from "../lib/prisma.js";
import { notDeleted } from "../lib/clinic-service.js";

interface StatsRow {
  clinicId: string;
  total: bigint;
  ok: bigint;
  median_latency: number | null;
}

/**
 * The fleet dashboard payload (PRD §6.2): status counters, open incidents, the
 * clinic grid sorted worst-first, and the business strip — assembled server-side
 * so the landing page is a single request.
 */
export default async function dashboardRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    "/api/dashboard/summary",
    { preHandler: app.requireAuth, schema: { tags: ["dashboard"] } },
    async () => {
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000);

      const [clinics, incidents, stats, subscriptions] = await Promise.all([
        prisma.clinic.findMany({
          where: { ...notDeleted, monitoringEnabled: true },
          select: {
            id: true,
            slug: true,
            displayName: true,
            status: true,
            lastStatus: true,
            lastCheckAt: true,
            consecutiveFailures: true,
            healthUrl: true,
          },
        }),
        prisma.incident.findMany({
          where: { closedAt: null },
          orderBy: { openedAt: "asc" },
          include: {
            clinic: { select: { id: true, slug: true, displayName: true } },
          },
        }),
        // 24h uptime and median latency per clinic, computed in the database.
        prisma.$queryRaw<StatsRow[]>`
          SELECT "clinicId",
                 COUNT(*)                                             AS total,
                 COUNT(*) FILTER (WHERE outcome::text = 'OK')         AS ok,
                 percentile_cont(0.5) WITHIN GROUP (ORDER BY "latencyMs")
                   FILTER (WHERE outcome::text = 'OK' AND "latencyMs" IS NOT NULL)
                                                                      AS median_latency
          FROM "HealthCheck"
          WHERE "checkedAt" >= ${since}
          GROUP BY "clinicId"
        `,
        prisma.subscription.findMany({
          select: { status: true, mrrCents: true },
        }),
      ]);

      const statsByClinic = new Map(
        stats.map((s) => [
          s.clinicId,
          {
            total: Number(s.total),
            ok: Number(s.ok),
            medianLatencyMs:
              s.median_latency != null ? Math.round(s.median_latency) : null,
          },
        ]),
      );

      // ── Counters ─────────────────────────────────────────────────────────────
      const counters = { up: 0, down: 0, locked: 0, noData: 0 };
      const grid = clinics.map((c) => {
        const s = statsByClinic.get(c.id);
        switch (c.lastStatus) {
          case HealthOutcome.OK:
            counters.up++;
            break;
          case HealthOutcome.LOCKED:
            counters.locked++;
            break;
          case HealthOutcome.DB_DOWN:
          case HealthOutcome.HTTP_ERROR:
          case HealthOutcome.UNREACHABLE:
            counters.down++;
            break;
          default:
            counters.noData++;
        }
        return {
          ...c,
          uptimePct24h: s && s.total > 0 ? (s.ok / s.total) * 100 : null,
          medianLatencyMs: s?.medianLatencyMs ?? null,
        };
      });

      // Worst first: locked/down before no-data before healthy.
      const severity = (o: string | null): number => {
        if (o === HealthOutcome.LOCKED) return 0;
        if (
          o === HealthOutcome.DB_DOWN ||
          o === HealthOutcome.HTTP_ERROR ||
          o === HealthOutcome.UNREACHABLE
        )
          return 1;
        if (o == null) return 2;
        return 3;
      };
      grid.sort(
        (a, b) =>
          severity(a.lastStatus) - severity(b.lastStatus) ||
          a.displayName.localeCompare(b.displayName),
      );

      // ── Business strip ───────────────────────────────────────────────────────
      const activeClinics = await prisma.clinic.count({
        where: { ...notDeleted, status: "ACTIVE" },
      });
      const mrrCents = subscriptions
        .filter((s) => REVENUE_STATUSES.includes(s.status))
        .reduce((sum, s) => sum + s.mrrCents, 0);
      const pastDueCount = subscriptions.filter(
        (s) => s.status === "past_due" || s.status === "unpaid",
      ).length;

      return {
        counters,
        incidents,
        clinics: grid,
        business: { activeClinics, mrrCents, pastDueCount },
        generatedAt: new Date().toISOString(),
      };
    },
  );
}
