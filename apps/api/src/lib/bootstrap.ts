import { randomBytes } from "node:crypto";
import { prisma } from "./prisma.js";
import { auth } from "./auth.js";
import { env } from "../config/env.js";

/**
 * Seed the first OWNER on an empty database (PRD §11). Runs at boot; once any user
 * exists, BOOTSTRAP_OWNER_EMAIL is ignored. A random password is generated and
 * printed once to the logs — the operator logs in with it and changes it.
 */
export async function bootstrapOwner(): Promise<void> {
  if (!env.BOOTSTRAP_OWNER_EMAIL) return;

  const userCount = await prisma.user.count();
  if (userCount > 0) return;

  const password = randomBytes(12).toString("base64url");

  try {
    await auth.api.createUser({
      body: {
        email: env.BOOTSTRAP_OWNER_EMAIL,
        password,
        name: "Owner",
        role: "OWNER",
      },
    });

    console.log(
      [
        "",
        "╔══════════════════════════════════════════════════════════════════╗",
        "║  BOOTSTRAP: first OWNER account created                           ║",
        "╠══════════════════════════════════════════════════════════════════╣",
        `║  email:    ${env.BOOTSTRAP_OWNER_EMAIL}`,
        `║  password: ${password}`,
        "║  Change this password after first login.                          ║",
        "╚══════════════════════════════════════════════════════════════════╝",
        "",
      ].join("\n"),
    );
  } catch (err) {
    console.error(
      "Bootstrap owner creation failed. Create the first OWNER manually.",
      err,
    );
  }
}
