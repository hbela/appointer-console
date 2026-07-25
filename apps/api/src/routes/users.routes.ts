import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { roleSchema } from "@appointer/shared";
import { prisma } from "../lib/prisma.js";
import { auth } from "../lib/auth.js";
import { audit } from "../lib/audit.js";

/**
 * Operator account management (PRD §4, §6.7). Invite-only: there is no public
 * registration, so an OWNER creates accounts here. OWNER-only throughout.
 */
export default async function usersRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get(
    "/api/users",
    { preHandler: app.requireOwner, schema: { tags: ["users"] } },
    async () => {
      const users = await prisma.user.findMany({
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          banned: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: { createdAt: "asc" },
      });
      return { users };
    },
  );

  // Create an operator. A temporary password is generated and returned once —
  // the OWNER passes it to the new operator, who changes it after signing in.
  r.post(
    "/api/users",
    {
      preHandler: app.requireOwner,
      schema: {
        tags: ["users"],
        body: z.object({
          email: z.string().email(),
          name: z.string().min(1).max(120),
          role: roleSchema.default("STAFF"),
        }),
      },
    },
    async (req, reply) => {
      const existing = await prisma.user.findUnique({
        where: { email: req.body.email },
      });
      if (existing) return reply.conflict("A user with that email already exists");

      const temporaryPassword = randomBytes(12).toString("base64url");

      try {
        await auth.api.createUser({
          body: {
            email: req.body.email,
            password: temporaryPassword,
            name: req.body.name,
            role: req.body.role,
          },
        });
      } catch (err) {
        req.log.error({ err }, "Failed to create operator");
        return reply.internalServerError("Could not create the operator account");
      }

      const user = await prisma.user.findUnique({
        where: { email: req.body.email },
        select: { id: true, name: true, email: true, role: true, banned: true },
      });

      await audit({
        actorId: req.user!.id,
        action: "user.create",
        entity: "User",
        entityId: user?.id,
        meta: { email: req.body.email, role: req.body.role },
      });

      return reply.status(201).send({ user, temporaryPassword });
    },
  );

  // Change role, or deactivate/reactivate. Deactivation uses better-auth's ban flag.
  r.patch(
    "/api/users/:id",
    {
      preHandler: app.requireOwner,
      schema: {
        tags: ["users"],
        params: z.object({ id: z.string() }),
        body: z.object({
          role: roleSchema.optional(),
          banned: z.boolean().optional(),
        }),
      },
    },
    async (req, reply) => {
      const target = await prisma.user.findUnique({ where: { id: req.params.id } });
      if (!target) return reply.notFound("User not found");

      // Guard against locking everyone out of the console.
      const demoting = req.body.role !== undefined && req.body.role !== "OWNER";
      const deactivating = req.body.banned === true;
      if (target.role === "OWNER" && (demoting || deactivating)) {
        const otherActiveOwners = await prisma.user.count({
          where: { role: "OWNER", banned: false, id: { not: target.id } },
        });
        if (otherActiveOwners === 0) {
          return reply.badRequest(
            "Cannot demote or deactivate the last active OWNER",
          );
        }
      }
      if (target.id === req.user!.id && deactivating) {
        return reply.badRequest("You cannot deactivate your own account");
      }

      const user = await prisma.user.update({
        where: { id: target.id },
        data: {
          ...(req.body.role !== undefined ? { role: req.body.role } : {}),
          ...(req.body.banned !== undefined
            ? { banned: req.body.banned, banReason: req.body.banned ? "Deactivated by owner" : null }
            : {}),
        },
        select: { id: true, name: true, email: true, role: true, banned: true },
      });

      // A deactivated operator's existing sessions must stop working immediately.
      if (req.body.banned === true) {
        await prisma.session.deleteMany({ where: { userId: target.id } });
      }

      await audit({
        actorId: req.user!.id,
        action: "user.update",
        entity: "User",
        entityId: user.id,
        meta: { role: req.body.role, banned: req.body.banned },
      });

      return { user };
    },
  );
}
