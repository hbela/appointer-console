import { z } from "zod";
import { prisma } from "./prisma.js";
import { env } from "../config/env.js";

/**
 * Operator-editable settings (PRD §6.7). Each value falls back to its environment
 * variable when unset in the database, so a fresh deploy behaves exactly as it did
 * before this table existed. Never holds secrets — API keys stay in the environment.
 */

export const settingsSchema = z.object({
  /** Where incident alerts are emailed. Empty disables email alerting. */
  alertEmailTo: z.string().email().nullable(),
  /** Health poll interval in minutes. Applied on the next scheduler tick. */
  healthPollMinutes: z.number().int().min(1).max(1440),
  /** How long HealthCheck rows are retained before pruning. */
  healthRetentionDays: z.number().int().min(1).max(3650),
  /** Optional n8n relay for incident events. */
  alertWebhookUrl: z.string().url().nullable(),
});

export type Settings = z.infer<typeof settingsSchema>;

/** Only these keys are persisted; anything else in the table is ignored. */
const KEYS = [
  "alertEmailTo",
  "healthPollMinutes",
  "healthRetentionDays",
  "alertWebhookUrl",
] as const;

function envDefaults(): Settings {
  return {
    alertEmailTo: env.ALERT_EMAIL_TO ?? null,
    healthPollMinutes: env.HEALTH_POLL_MINUTES,
    healthRetentionDays: env.HEALTH_RETENTION_DAYS,
    alertWebhookUrl: env.ALERT_WEBHOOK_URL ?? null,
  };
}

// Short-lived cache so the poller and alert path don't hit the DB constantly.
let cache: { value: Settings; at: number } | null = null;
const CACHE_TTL_MS = 10_000;

export async function getSettings(force = false): Promise<Settings> {
  if (!force && cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.value;

  const merged: Record<string, unknown> = { ...envDefaults() };
  try {
    const rows = await prisma.setting.findMany({
      where: { key: { in: [...KEYS] } },
    });
    for (const row of rows) {
      // A stored null means "explicitly cleared", which is distinct from unset.
      merged[row.key] = row.value;
    }
  } catch (err) {
    console.error("Failed to read settings, using environment defaults", err);
  }

  const parsed = settingsSchema.safeParse(merged);
  const value = parsed.success ? parsed.data : envDefaults();
  if (!parsed.success) {
    console.error("Stored settings failed validation, using environment defaults");
  }

  cache = { value, at: Date.now() };
  return value;
}

export async function updateSettings(
  patch: Partial<Settings>,
  actorId: string,
): Promise<Settings> {
  for (const [key, value] of Object.entries(patch)) {
    if (!KEYS.includes(key as (typeof KEYS)[number])) continue;
    await prisma.setting.upsert({
      where: { key },
      create: { key, value: value as never, updatedById: actorId },
      update: { value: value as never, updatedById: actorId },
    });
  }
  cache = null;
  return getSettings(true);
}

/** Drop the cache — used after a settings write from another path. */
export function invalidateSettingsCache(): void {
  cache = null;
}
