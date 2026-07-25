import { formatDistanceToNow, format } from "date-fns";
import type {
  ClinicStatus,
  HealthOutcome,
  SubscriptionStatus,
} from "@appointer/shared";

export function euros(cents: number | null | undefined): string {
  if (cents == null) return "—";
  return new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  }).format(cents / 100);
}

export function relative(iso: string | null | undefined): string {
  if (!iso) return "never";
  return formatDistanceToNow(new Date(iso), { addSuffix: true });
}

export function shortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return format(new Date(iso), "d MMM yyyy");
}

export const STATUS_LABELS: Record<ClinicStatus, string> = {
  LEAD: "Lead",
  INTAKE: "Intake",
  PROVISIONING: "Provisioning",
  PILOT: "Pilot",
  ACTIVE: "Active",
  PAUSED: "Paused",
  CHURNED: "Churned",
};

/** Tailwind tint per lifecycle stage for the status badge. */
export const STATUS_TINT: Record<ClinicStatus, string> = {
  LEAD: "bg-slate-500/15 text-slate-300 ring-slate-500/30",
  INTAKE: "bg-sky-500/15 text-sky-300 ring-sky-500/30",
  PROVISIONING: "bg-indigo-500/15 text-indigo-300 ring-indigo-500/30",
  PILOT: "bg-amber-500/15 text-amber-300 ring-amber-500/30",
  ACTIVE: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30",
  PAUSED: "bg-orange-500/15 text-orange-300 ring-orange-500/30",
  CHURNED: "bg-rose-500/15 text-rose-300 ring-rose-500/30",
};

export const HEALTH_LABELS: Record<HealthOutcome, string> = {
  OK: "Healthy",
  LOCKED: "Locked",
  DB_DOWN: "DB down",
  HTTP_ERROR: "HTTP error",
  UNREACHABLE: "Unreachable",
};

export const HEALTH_COLOR: Record<HealthOutcome, string> = {
  OK: "bg-emerald-500",
  LOCKED: "bg-purple-500",
  DB_DOWN: "bg-rose-500",
  HTTP_ERROR: "bg-rose-500",
  UNREACHABLE: "bg-slate-500",
};

export const SUBSCRIPTION_TINT: Record<SubscriptionStatus, string> = {
  active: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30",
  trialing: "bg-sky-500/15 text-sky-300 ring-sky-500/30",
  past_due: "bg-rose-500/15 text-rose-300 ring-rose-500/30",
  canceled: "bg-slate-500/15 text-slate-300 ring-slate-500/30",
  incomplete: "bg-amber-500/15 text-amber-300 ring-amber-500/30",
  unpaid: "bg-rose-500/15 text-rose-300 ring-rose-500/30",
  paused: "bg-orange-500/15 text-orange-300 ring-orange-500/30",
};
