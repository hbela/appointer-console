import type { FastifyInstance } from "fastify";
import { auth } from "../lib/auth.js";

/**
 * Mount the better-auth handler at /api/auth/*. better-auth speaks the WHATWG
 * Request/Response API, so we bridge Fastify's req/reply across. Fastify has
 * already parsed the JSON body; we re-serialise it for the handler.
 */
export default async function authRoutes(app: FastifyInstance) {
  app.route({
    method: ["GET", "POST"],
    url: "/api/auth/*",
    // better-auth does its own validation; skip the Zod type provider here.
    handler: async (request, reply) => {
      try {
        const url = new URL(request.url, `http://${request.headers.host}`);
        const headers = new Headers();
        for (const [key, value] of Object.entries(request.headers)) {
          if (Array.isArray(value)) headers.set(key, value.join(", "));
          else if (typeof value === "string") headers.set(key, value);
        }

        const req = new Request(url.toString(), {
          method: request.method,
          headers,
          body:
            request.method !== "GET" && request.body != null
              ? JSON.stringify(request.body)
              : undefined,
        });

        const response = await auth.handler(req);
        reply.status(response.status);
        response.headers.forEach((value, key) => reply.header(key, value));
        reply.send(response.body ? await response.text() : null);
      } catch (err) {
        request.log.error({ err }, "better-auth handler failed");
        reply.status(500).send({ error: "Internal authentication error" });
      }
    },
  });
}
