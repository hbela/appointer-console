import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { admin } from "better-auth/plugins";
import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements, adminAc } from "better-auth/plugins/admin/access";
import { prisma } from "./prisma.js";
import { env, isProd } from "../config/env.js";

// Custom operator roles for the admin plugin. Fine-grained permissions are
// enforced server-side in the Fastify routes; here OWNER simply carries the full
// admin capability set (so it may create/manage operator accounts) and STAFF none.
const ac = createAccessControl({ ...defaultStatements });
const OWNER = ac.newRole({ ...adminAc.statements });
const STAFF = ac.newRole({});

/**
 * better-auth, same shape as the companion repo's `apps/api/src/lib/auth.ts`:
 * email+password, invite-only (no public sign-up), roles as a Prisma enum via the
 * admin plugin (`defaultRole: STAFF`, `adminRoles: [OWNER]`). 30-day sessions.
 */
export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: [env.WEB_ORIGIN],

  emailAndPassword: {
    enabled: true,
    // Invite-only: an OWNER creates accounts; there is no public registration.
    disableSignUp: true,
  },

  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 days
    updateAge: 60 * 60 * 24, // refresh the cookie at most once a day
  },

  advanced: {
    defaultCookieAttributes: {
      sameSite: isProd ? "lax" : "lax",
      secure: isProd,
    },
  },

  plugins: [
    admin({
      ac,
      roles: { OWNER, STAFF },
      defaultRole: "STAFF",
      adminRoles: ["OWNER"],
    }),
  ],
});

export type Session = typeof auth.$Infer.Session;
export type AuthUser = Session["user"];
