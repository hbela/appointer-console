import { createAuthClient } from "better-auth/react";
import { adminClient } from "better-auth/client/plugins";

/**
 * better-auth React client. The dev server proxies /api/auth to the Fastify API,
 * so the origin is the same and the session cookie is first-party.
 */
export const authClient = createAuthClient({
  baseURL: window.location.origin,
  plugins: [adminClient()],
});

export const { signIn, signOut, useSession } = authClient;

export type OperatorRole = "OWNER" | "STAFF";
