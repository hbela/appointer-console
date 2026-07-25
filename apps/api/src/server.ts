import Fastify, { type FastifyError } from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import sensible from "@fastify/sensible";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import {
  serializerCompiler,
  validatorCompiler,
  jsonSchemaTransform,
  hasZodFastifySchemaValidationErrors,
} from "fastify-type-provider-zod";
import { env, isProd } from "./config/env.js";
import authPlugin from "./plugins/auth.plugin.js";
import authRoutes from "./routes/auth.routes.js";
import healthRoutes from "./routes/health.routes.js";
import clinicsRoutes from "./routes/clinics.routes.js";
import checklistRoutes from "./routes/checklist.routes.js";
import healthMonitorRoutes from "./routes/health-monitor.routes.js";
import incidentsRoutes from "./routes/incidents.routes.js";
import dashboardRoutes from "./routes/dashboard.routes.js";
import billingRoutes from "./routes/billing.routes.js";
import usersRoutes from "./routes/users.routes.js";
import settingsRoutes from "./routes/settings.routes.js";
import stripeWebhookRoutes from "./routes/stripe-webhook.routes.js";

export async function buildServer() {
  const app = Fastify({
    logger: isProd
      ? true
      : { transport: { target: "pino-pretty", options: { colorize: true } } },
  }).withTypeProvider();

  // Zod as the validator + serializer for every typed route.
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cors, {
    origin: env.WEB_ORIGIN,
    credentials: true,
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
  });
  await app.register(sensible);

  await app.register(swagger, {
    openapi: {
      info: { title: "Appointer Console API", version: "0.1.0" },
    },
    transform: jsonSchemaTransform,
  });
  await app.register(swaggerUi, { routePrefix: "/api/docs" });

  // Uniform error shape; surface Zod validation errors as 400.
  app.setErrorHandler((error: FastifyError, _req, reply) => {
    if (hasZodFastifySchemaValidationErrors(error)) {
      return reply.status(400).send({
        statusCode: 400,
        error: "Bad Request",
        message: "Request validation failed",
        details: error.validation,
      });
    }
    if (error.statusCode && error.statusCode < 500) {
      return reply.status(error.statusCode).send({
        statusCode: error.statusCode,
        error: error.name,
        message: error.message,
      });
    }
    reply.log.error({ err: error }, "unhandled error");
    return reply.status(500).send({
      statusCode: 500,
      error: "Internal Server Error",
      message: isProd ? "Internal Server Error" : error.message,
    });
  });

  // The Stripe webhook needs the raw body, so it registers its own content-type
  // parser and must be set up before the JSON-consuming routes.
  await app.register(stripeWebhookRoutes);

  // Auth session loader + role guards, then routes.
  await app.register(authPlugin);
  await app.register(authRoutes);
  await app.register(healthRoutes);
  await app.register(clinicsRoutes);
  await app.register(checklistRoutes);
  await app.register(healthMonitorRoutes);
  await app.register(incidentsRoutes);
  await app.register(dashboardRoutes);
  await app.register(billingRoutes);
  await app.register(usersRoutes);
  await app.register(settingsRoutes);

  return app;
}
