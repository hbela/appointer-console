import { z } from "zod";
import { clinicStatusSchema, planSchema } from "./enums.js";

/** slug must equal the tenant stack's CLINIC_ID: lowercase kebab-case, unique. */
export const slugSchema = z
  .string()
  .min(2)
  .max(50)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Must be lowercase letters, numbers and single hyphens (kebab-case)",
  );

const emptyToUndefined = (v: unknown) =>
  typeof v === "string" && v.trim() === "" ? undefined : v;

const optionalUrl = z.preprocess(
  emptyToUndefined,
  z.string().url().optional().nullable(),
);
const optionalString = z.preprocess(
  emptyToUndefined,
  z.string().optional().nullable(),
);

export const clinicLinksSchema = z
  .object({
    sentryApi: z.string().url().optional(),
    sentryWeb: z.string().url().optional(),
    uptimeRobot: z.string().url().optional(),
    healthchecksIo: z.string().url().optional(),
    n8nWebhookPrefix: z.string().optional(),
    retellAgentId: z.string().optional(),
    retellLlmId: z.string().optional(),
    coolifyResource: z.string().url().optional(),
  })
  .partial();
export type ClinicLinks = z.infer<typeof clinicLinksSchema>;

export const createClinicSchema = z.object({
  slug: slugSchema,
  displayName: z.string().min(1).max(120),
  legalName: optionalString,
  ownerName: optionalString,
  ownerEmail: z.preprocess(
    emptyToUndefined,
    z.string().email().optional().nullable(),
  ),
  ownerPhone: optionalString,
  country: optionalString,
  timezone: optionalString,
  domain: optionalString,
  healthUrl: optionalUrl,
  status: clinicStatusSchema.default("LEAD"),
  plan: planSchema.default("NONE"),
  monitoringEnabled: z.boolean().default(false),
  links: clinicLinksSchema.optional(),
  notes: optionalString,
});
export type CreateClinicInput = z.infer<typeof createClinicSchema>;

/** Update = every create field optional, plus churnReason. slug is immutable. */
export const updateClinicSchema = createClinicSchema
  .omit({ slug: true })
  .partial()
  .extend({
    churnReason: optionalString,
  });
export type UpdateClinicInput = z.infer<typeof updateClinicSchema>;

export const checklistItemPatchSchema = z.object({
  done: z.boolean().optional(),
  note: optionalString,
});
export type ChecklistItemPatch = z.infer<typeof checklistItemPatchSchema>;
