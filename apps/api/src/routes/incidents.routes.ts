import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { audit } from "../lib/audit.js";

/** Incident list and acknowledgement (PRD §6.2, §10.2). */
export default async function incidentsRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    "/api/incidents",
    {
      preHandler: app.requireAuth,
      schema: {
        tags: ["incidents"],
        querystring: z.object({
          open: z.coerce.boolean().optional(),
          limit: z.coerce.number().min(1).max(200).default(50),
        }),
      },
    },
    async (req) => {
      const incidents = await prisma.incident.findMany({
        where: req.query.open ? { closedAt: null } : {},
        orderBy: { openedAt: "desc" },
        take: req.query.limit,
        include: {
          clinic: { select: { id: true, slug: true, displayName: true } },
        },
      });
      return { incidents };
    },
  );

  r.post(
    "/api/incidents/:id/ack",
    {
      preHandler: app.requireAuth,
      schema: {
        tags: ["incidents"],
        params: z.object({ id: z.string() }),
        body: z.object({ note: z.string().optional() }).optional(),
      },
    },
    async (req, reply) => {
      const incident = await prisma.incident.findUnique({
        where: { id: req.params.id },
      });
      if (!incident) return reply.notFound("Incident not found");

      const updated = await prisma.incident.update({
        where: { id: incident.id },
        data: {
          acknowledgedAt: incident.acknowledgedAt ?? new Date(),
          acknowledgedById: req.user!.id,
          ...(req.body?.note ? { note: req.body.note } : {}),
        },
      });

      await audit({
        actorId: req.user!.id,
        action: "incident.ack",
        entity: "Incident",
        entityId: incident.id,
        meta: { clinicId: incident.clinicId, kind: incident.kind },
      });

      return { incident: updated };
    },
  );
}
