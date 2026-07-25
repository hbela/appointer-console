import { Resend } from "resend";
import { env } from "../config/env.js";
import { getSettings } from "./settings.js";

/**
 * Alert email via Resend (PRD §7.3). When RESEND_API_KEY or ALERT_EMAIL_TO is
 * unset the mailer degrades to logging the message — incidents are still recorded
 * and the alert path stays exercised in development.
 */
let client: Resend | null = null;

/** Whether a Resend key is present at all; the recipient is a runtime setting. */
export const mailerConfigured = Boolean(env.RESEND_API_KEY);

function getClient(): Resend | null {
  if (!env.RESEND_API_KEY) return null;
  client ??= new Resend(env.RESEND_API_KEY);
  return client;
}

export async function sendAlertEmail(
  subject: string,
  text: string,
): Promise<boolean> {
  // Recipient is operator-editable in Settings, falling back to ALERT_EMAIL_TO.
  const { alertEmailTo: to } = await getSettings();
  const resend = getClient();

  if (!resend || !to) {
    console.log(
      `[alert:email disabled] would send to ${to ?? "(no ALERT_EMAIL_TO)"}: ${subject}\n${text}`,
    );
    return false;
  }

  try {
    const { data, error } = await resend.emails.send({
      from: env.ALERT_EMAIL_FROM,
      to: [to],
      subject,
      text,
    });
    if (error) {
      console.error("Resend rejected the alert email", error);
      return false;
    }
    console.log(`[alert:email sent] to=${to} id=${data?.id ?? "?"} subject="${subject}"`);
    return true;
  } catch (err) {
    console.error("Failed to send alert email", err);
    return false;
  }
}
