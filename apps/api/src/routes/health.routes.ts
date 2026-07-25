import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";

/**
 * The console's OWN health endpoint — public and DB-probing. Monitored by
 * UptimeRobot like any clinic (PRD §7.3). This is what catches the console itself
 * being down, which the internal poller cannot.
 */
export default async function healthRoutes(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().get(
    "/api/health",
    {
      schema: {
        tags: ["health"],
        response: {
          200: z.object({
            status: z.literal("ok"),
            db: z.literal("ok"),
            time: z.string(),
          }),
          503: z.object({
            status: z.literal("error"),
            db: z.literal("down"),
            time: z.string(),
          }),
        },
      },
    },
    async (_req, reply) => {
      try {
        await prisma.$queryRaw`SELECT 1`;
        return { status: "ok" as const, db: "ok" as const, time: new Date().toISOString() };
      } catch {
        return reply
          .status(503)
          .send({ status: "error" as const, db: "down" as const, time: new Date().toISOString() });
      }
    },
  );
}
