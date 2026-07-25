import { bootstrapOwner } from "../lib/bootstrap.js";
import { prisma } from "../lib/prisma.js";

/** Standalone `pnpm bootstrap` — create the first OWNER without starting the API. */
await bootstrapOwner();
await prisma.$disconnect();
