import type { Clinic, Incident } from "@prisma/client";
import { sendAlertEmail } from "./mailer.js";
import { getSettings } from "./settings.js";

/**
 * Alert dispatch (PRD §7.3). Fired once when an incident opens and once when it
 * closes — never per poll. Email is the primary channel; an optional n8n webhook
 * relays the same event.
 */

const KIND_TEXT: Record<string, string> = {
  DOWN: "is unreachable",
  DB_DOWN: "has a database failure",
  LOCKED: "is LOCKED — the stack is up but every booking touching patient data fails",
  CERT_EXPIRING: "has a certificate expiring",
};

function describe(clinic: Clinic, incident: Incident): string {
  return `${clinic.displayName} (${clinic.slug}) ${KIND_TEXT[incident.kind] ?? "has an issue"}`;
}

async function postWebhook(payload: Record<string, unknown>): Promise<void> {
  const { alertWebhookUrl } = await getSettings();
  if (!alertWebhookUrl) return;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    await fetch(alertWebhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timer);
  } catch (err) {
    console.error("Alert webhook failed", err);
  }
}

export async function notifyIncidentOpened(
  clinic: Clinic,
  incident: Incident,
): Promise<void> {
  const summary = describe(clinic, incident);
  const subject = `🔴 ${clinic.displayName}: ${incident.kind}`;
  const body = [
    summary,
    "",
    `Clinic:    ${clinic.displayName} (${clinic.slug})`,
    `Kind:      ${incident.kind}`,
    `Opened:    ${incident.openedAt.toISOString()}`,
    `Health:    ${clinic.healthUrl ?? "—"}`,
    `Last seen: ${clinic.lastCheckAt?.toISOString() ?? "never"}`,
    "",
    incident.kind === "LOCKED"
      ? "A locked stack needs a human to paste the master key. See the disaster-recovery runbook."
      : "",
  ]
    .join("\n")
    .trim();

  await sendAlertEmail(subject, body);
  await postWebhook({
    event: "incident.opened",
    clinicSlug: clinic.slug,
    clinicName: clinic.displayName,
    kind: incident.kind,
    openedAt: incident.openedAt,
    incidentId: incident.id,
  });
}

export async function notifyIncidentClosed(
  clinic: Clinic,
  incident: Incident,
): Promise<void> {
  const openedMs = incident.closedAt
    ? incident.closedAt.getTime() - incident.openedAt.getTime()
    : 0;
  const minutes = Math.max(1, Math.round(openedMs / 60000));

  const subject = `✅ ${clinic.displayName}: recovered (${incident.kind})`;
  const body = [
    `${clinic.displayName} (${clinic.slug}) has recovered.`,
    "",
    `Kind:     ${incident.kind}`,
    `Opened:   ${incident.openedAt.toISOString()}`,
    `Closed:   ${incident.closedAt?.toISOString() ?? "now"}`,
    `Duration: ~${minutes} min`,
  ].join("\n");

  await sendAlertEmail(subject, body);
  await postWebhook({
    event: "incident.closed",
    clinicSlug: clinic.slug,
    clinicName: clinic.displayName,
    kind: incident.kind,
    closedAt: incident.closedAt,
    durationMinutes: minutes,
    incidentId: incident.id,
  });
}
