import { initSentry, Sentry } from "./lib/sentry.js";

// Sentry must init before anything it should instrument.
initSentry();

import { env } from "./config/env.js";
import { buildServer } from "./server.js";
import { bootstrapOwner } from "./lib/bootstrap.js";
import { prisma } from "./lib/prisma.js";
import { startScheduler, stopScheduler } from "./services/health-poller.js";
import { assertPricesAtBoot } from "./config/plans.js";

async function main() {
  const app = await buildServer();

  await bootstrapOwner();

  await app.listen({ port: env.PORT, host: "0.0.0.0" });
  app.log.info(`Appointer Console API listening on :${env.PORT}`);

  // A stale price id must fail loudly at boot, not when a customer clicks Pay.
  await assertPricesAtBoot({
    info: (msg) => app.log.info(msg),
    warn: (msg) => app.log.warn(msg),
  });

  // In-process health poller — single instance by design (PRD §7.1).
  startScheduler({
    info: (msg) => app.log.info(msg),
    error: (obj, msg) => app.log.error({ err: obj }, msg),
  });

  const shutdown = async (signal: string) => {
    app.log.info(`${signal} received, shutting down`);
    stopScheduler();
    await app.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((err) => {
  Sentry.captureException(err);
  console.error("Fatal boot error:", err);
  process.exit(1);
});
