import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { HealthOutcome } from "@appointer/shared";
import { prisma } from "../lib/prisma.js";
import { audit } from "../lib/audit.js";
import { notDeleted } from "../lib/clinic-service.js";
import { checkClinic } from "../services/health-poller.js";

const RANGE_HOURS = { "24h": 24, "7d": 24 * 7 } as const;

/**
 * Per-clinic health history and the manual "Check now" action (PRD §6.4 Health).
 */
export default async function healthMonitorRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    "/api/clinics/:id/health",
    {
      preHandler: app.requireAuth,
      schema: {
        tags: ["health"],
        params: z.object({ id: z.string() }),
        querystring: z.object({ range: z.enum(["24h", "7d"]).default("24h") }),
      },
    },
    async (req, reply) => {
      const clinic = await prisma.clinic.findFirst({
        where: { id: req.params.id, ...notDeleted },
      });
      if (!clinic) return reply.notFound("Clinic not found");

      const since = new Date(
        Date.now() - RANGE_HOURS[req.query.range] * 60 * 60 * 1000,
      );

      const [checks, incidents] = await Promise.all([
        prisma.healthCheck.findMany({
          where: { clinicId: clinic.id, checkedAt: { gte: since } },
          orderBy: { checkedAt: "desc" },
          take: 2500,
        }),
        prisma.incident.findMany({
          where: { clinicId: clinic.id },
          orderBy: { openedAt: "desc" },
          take: 25,
        }),
      ]);

      // Outcome breakdown + uptime over the window.
      const breakdown: Record<string, number> = {};
      let latencySum = 0;
      let latencyCount = 0;
      for (const c of checks) {
        breakdown[c.outcome] = (breakdown[c.outcome] ?? 0) + 1;
        if (c.latencyMs != null && c.outcome === HealthOutcome.OK) {
          latencySum += c.latencyMs;
          latencyCount++;
        }
      }
      const okCount = breakdown[HealthOutcome.OK] ?? 0;

      return {
        clinic: {
          id: clinic.id,
          slug: clinic.slug,
          displayName: clinic.displayName,
          healthUrl: clinic.healthUrl,
          monitoringEnabled: clinic.monitoringEnabled,
          lastStatus: clinic.lastStatus,
          lastCheckAt: clinic.lastCheckAt,
          consecutiveFailures: clinic.consecutiveFailures,
        },
        range: req.query.range,
        summary: {
          total: checks.length,
          uptimePct: checks.length ? (okCount / checks.length) * 100 : null,
          avgLatencyMs: latencyCount ? Math.round(latencySum / latencyCount) : null,
          breakdown,
          keyFingerprint:
            checks.find((c) => c.keyFingerprint)?.keyFingerprint ?? null,
        },
        checks,
        incidents,
      };
    },
  );

  r.post(
    "/api/clinics/:id/check",
    {
      preHandler: app.requireAuth,
      schema: { tags: ["health"], params: z.object({ id: z.string() }) },
    },
    async (req, reply) => {
      const clinic = await prisma.clinic.findFirst({
        where: { id: req.params.id, ...notDeleted },
      });
      if (!clinic) return reply.notFound("Clinic not found");
      if (!clinic.healthUrl) {
        return reply.badRequest("This clinic has no healthUrl configured");
      }

      const check = await checkClinic(clinic);

      await audit({
        actorId: req.user!.id,
        action: "clinic.check",
        entity: "Clinic",
        entityId: clinic.id,
        meta: { outcome: check.outcome, latencyMs: check.latencyMs },
      });

      return { check };
    },
  );
}
