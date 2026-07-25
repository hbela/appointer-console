import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { checklistItemPatchSchema } from "@appointer/shared";
import { prisma } from "../lib/prisma.js";
import { audit } from "../lib/audit.js";
import { notDeleted } from "../lib/clinic-service.js";

/**
 * Onboarding checklist (PRD §6.4 Onboarding, §9). Both OWNER and STAFF may tick
 * items and add notes.
 */
export default async function checklistRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    "/api/clinics/:id/checklist",
    { preHandler: app.requireAuth, schema: { tags: ["checklist"], params: z.object({ id: z.string() }) } },
    async (req, reply) => {
      const clinic = await prisma.clinic.findFirst({
        where: { id: req.params.id, ...notDeleted },
        select: { id: true },
      });
      if (!clinic) return reply.notFound("Clinic not found");

      const items = await prisma.checklistItem.findMany({
        where: { clinicId: clinic.id },
        orderBy: { order: "asc" },
      });
      return { items };
    },
  );

  r.patch(
    "/api/clinics/:id/checklist/:itemId",
    {
      preHandler: app.requireAuth,
      schema: {
        tags: ["checklist"],
        params: z.object({ id: z.string(), itemId: z.string() }),
        body: checklistItemPatchSchema,
      },
    },
    async (req, reply) => {
      const item = await prisma.checklistItem.findFirst({
        where: { id: req.params.itemId, clinicId: req.params.id },
      });
      if (!item) return reply.notFound("Checklist item not found");

      const data: Record<string, unknown> = {};
      if (req.body.done !== undefined) {
        data.done = req.body.done;
        data.doneAt = req.body.done ? new Date() : null;
        data.doneById = req.body.done ? req.user!.id : null;
      }
      if (req.body.note !== undefined) data.note = req.body.note;

      const updated = await prisma.checklistItem.update({
        where: { id: item.id },
        data,
      });

      await audit({
        actorId: req.user!.id,
        action: "checklist.update",
        entity: "ChecklistItem",
        entityId: item.id,
        meta: { clinicId: req.params.id, key: item.key, done: updated.done },
      });

      return { item: updated };
    },
  );
}
