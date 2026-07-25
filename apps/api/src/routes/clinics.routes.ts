import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import {
  createClinicSchema,
  updateClinicSchema,
  clinicStatusSchema,
  planSchema,
  ClinicStatus,
} from "@appointer/shared";
import { prisma } from "../lib/prisma.js";
import { audit } from "../lib/audit.js";
import {
  checklistSeedData,
  clinicInclude,
  defaultHealthUrl,
  notDeleted,
} from "../lib/clinic-service.js";

const idParam = z.object({ id: z.string() });

const listQuery = z.object({
  status: clinicStatusSchema.optional(),
  plan: planSchema.optional(),
  search: z.string().optional(),
});

/** Fields a STAFF operator is allowed to change on a clinic (PRD §4). */
const STAFF_WRITABLE_FIELDS = new Set(["notes"]);

export default async function clinicsRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();

  // ── List ───────────────────────────────────────────────────────────────────
  r.get(
    "/api/clinics",
    { preHandler: app.requireAuth, schema: { tags: ["clinics"], querystring: listQuery } },
    async (req) => {
      const { status, plan, search } = req.query;
      const clinics = await prisma.clinic.findMany({
        where: {
          ...notDeleted,
          ...(status ? { status } : {}),
          ...(plan ? { plan } : {}),
          ...(search
            ? {
                OR: [
                  { slug: { contains: search, mode: "insensitive" } },
                  { displayName: { contains: search, mode: "insensitive" } },
                  { legalName: { contains: search, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        include: clinicInclude,
        orderBy: { displayName: "asc" },
      });
      return { clinics };
    },
  );

  // ── Detail ───────────────────────────────────────────────────────────────────
  r.get(
    "/api/clinics/:id",
    { preHandler: app.requireAuth, schema: { tags: ["clinics"], params: idParam } },
    async (req, reply) => {
      const clinic = await prisma.clinic.findFirst({
        where: { id: req.params.id, ...notDeleted },
        include: {
          ...clinicInclude,
          checklist: { orderBy: { order: "asc" } },
        },
      });
      if (!clinic) return reply.notFound("Clinic not found");
      return { clinic };
    },
  );

  // ── Create (OWNER) ───────────────────────────────────────────────────────────
  r.post(
    "/api/clinics",
    { preHandler: app.requireOwner, schema: { tags: ["clinics"], body: createClinicSchema } },
    async (req, reply) => {
      const input = req.body;

      const existing = await prisma.clinic.findUnique({ where: { slug: input.slug } });
      if (existing) return reply.conflict(`A clinic with slug "${input.slug}" already exists`);

      const healthUrl = defaultHealthUrl(input.domain, input.healthUrl);
      const goLiveAt = input.status === ClinicStatus.ACTIVE ? new Date() : null;
      const churnedAt = input.status === ClinicStatus.CHURNED ? new Date() : null;

      const clinic = await prisma.$transaction(async (tx) => {
        const created = await tx.clinic.create({
          data: {
            slug: input.slug,
            displayName: input.displayName,
            legalName: input.legalName ?? null,
            ownerName: input.ownerName ?? null,
            ownerEmail: input.ownerEmail ?? null,
            ownerPhone: input.ownerPhone ?? null,
            country: input.country ?? null,
            timezone: input.timezone ?? null,
            domain: input.domain ?? null,
            healthUrl,
            status: input.status,
            plan: input.plan,
            monitoringEnabled: input.monitoringEnabled,
            links: (input.links ?? {}) as object,
            notes: input.notes ?? null,
            goLiveAt,
            churnedAt,
          },
        });
        await tx.checklistItem.createMany({ data: checklistSeedData(created.id) });
        return created;
      });

      await audit({
        actorId: req.user!.id,
        action: "clinic.create",
        entity: "Clinic",
        entityId: clinic.id,
        meta: { slug: clinic.slug, status: clinic.status },
      });

      return reply.status(201).send({ clinic });
    },
  );

  // ── Update (OWNER for most fields; STAFF may edit notes only) ─────────────────
  r.patch(
    "/api/clinics/:id",
    { preHandler: app.requireAuth, schema: { tags: ["clinics"], params: idParam, body: updateClinicSchema } },
    async (req, reply) => {
      const input = req.body;

      // STAFF may only touch whitelisted fields.
      if (req.user!.role !== "OWNER") {
        const touched = Object.keys(input).filter(
          (k) => input[k as keyof typeof input] !== undefined,
        );
        const disallowed = touched.filter((k) => !STAFF_WRITABLE_FIELDS.has(k));
        if (disallowed.length > 0) {
          return reply.forbidden(
            `STAFF may only edit: ${[...STAFF_WRITABLE_FIELDS].join(", ")}`,
          );
        }
      }

      const current = await prisma.clinic.findFirst({
        where: { id: req.params.id, ...notDeleted },
      });
      if (!current) return reply.notFound("Clinic not found");

      const data: Record<string, unknown> = {};
      for (const key of Object.keys(input) as (keyof typeof input)[]) {
        if (input[key] !== undefined) data[key] = input[key];
      }

      // Re-default healthUrl if the domain changed and healthUrl wasn't explicitly set.
      if (data.domain !== undefined && input.healthUrl === undefined) {
        data.healthUrl = defaultHealthUrl(input.domain, null);
      }
      if (data.links !== undefined) data.links = (input.links ?? {}) as object;

      // Lifecycle stamping (PRD §5.1).
      const nextStatus = input.status;
      if (nextStatus && nextStatus !== current.status) {
        if (nextStatus === ClinicStatus.ACTIVE && !current.goLiveAt) {
          data.goLiveAt = new Date();
        }
        if (nextStatus === ClinicStatus.CHURNED) {
          const reason = input.churnReason ?? current.churnReason;
          if (!reason) {
            return reply.badRequest("Entering CHURNED requires a churnReason");
          }
          data.churnedAt = current.churnedAt ?? new Date();
          data.churnReason = reason;
        }
      }

      const clinic = await prisma.clinic.update({
        where: { id: current.id },
        data,
        include: clinicInclude,
      });

      await audit({
        actorId: req.user!.id,
        action: nextStatus && nextStatus !== current.status ? "clinic.transition" : "clinic.update",
        entity: "Clinic",
        entityId: clinic.id,
        meta: {
          fields: Object.keys(data),
          ...(nextStatus && nextStatus !== current.status
            ? { from: current.status, to: nextStatus }
            : {}),
        },
      });

      return { clinic };
    },
  );

  // ── Delete (OWNER, soft) ──────────────────────────────────────────────────────
  r.delete(
    "/api/clinics/:id",
    { preHandler: app.requireOwner, schema: { tags: ["clinics"], params: idParam } },
    async (req, reply) => {
      const current = await prisma.clinic.findFirst({
        where: { id: req.params.id, ...notDeleted },
      });
      if (!current) return reply.notFound("Clinic not found");

      await prisma.clinic.update({
        where: { id: current.id },
        data: { deletedAt: new Date(), monitoringEnabled: false },
      });

      await audit({
        actorId: req.user!.id,
        action: "clinic.delete",
        entity: "Clinic",
        entityId: current.id,
        meta: { slug: current.slug },
      });

      return reply.status(204).send();
    },
  );
}
