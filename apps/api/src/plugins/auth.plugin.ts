import fp from "fastify-plugin";
import type { preHandlerHookHandler } from "fastify";
import { auth } from "../lib/auth.js";

/** The current operator, resolved from the better-auth session cookie. */
export interface CurrentUser {
  id: string;
  email: string;
  name: string;
  role: "OWNER" | "STAFF";
}

declare module "fastify" {
  interface FastifyRequest {
    user: CurrentUser | null;
  }
  interface FastifyInstance {
    /** preHandler: 401 unless a session is present. */
    requireAuth: preHandlerHookHandler;
    /** preHandler: 401 unless a session is present, 403 unless role === OWNER. */
    requireOwner: preHandlerHookHandler;
  }
}

/** Convert Fastify's incoming headers into a WHATWG Headers for better-auth. */
function toHeaders(raw: Record<string, unknown>): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(raw)) {
    if (Array.isArray(value)) headers.set(key, value.join(", "));
    else if (typeof value === "string") headers.set(key, value);
  }
  return headers;
}

export default fp(
  async (app) => {
    app.decorateRequest("user", null);

    // Resolve the session once per request; routes then gate on `req.user`.
    app.addHook("onRequest", async (req) => {
      const session = await auth.api.getSession({ headers: toHeaders(req.headers) });
      // A deactivated (banned) operator is treated as signed out, even if a cookie
      // survived — sessions are also deleted at deactivation time.
      const banned = Boolean((session?.user as { banned?: boolean } | undefined)?.banned);
      req.user = session && !banned
        ? {
            id: session.user.id,
            email: session.user.email,
            name: session.user.name,
            role: (session.user as { role?: string }).role === "OWNER" ? "OWNER" : "STAFF",
          }
        : null;
    });

    app.decorate("requireAuth", async (req, reply) => {
      if (!req.user) return reply.unauthorized("Authentication required");
    });

    app.decorate("requireOwner", async (req, reply) => {
      if (!req.user) return reply.unauthorized("Authentication required");
      if (req.user.role !== "OWNER") return reply.forbidden("Owner role required");
    });
  },
  { name: "auth-plugin" },
);
