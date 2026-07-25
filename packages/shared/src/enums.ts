import { z } from "zod";

/**
 * Enums shared by the API (Prisma) and the web app. Kept as `const` objects plus
 * a Zod enum so both a value list and runtime validation are available. These must
 * stay in lockstep with the Prisma schema's enums.
 */

// ── Clinic lifecycle ─────────────────────────────────────────────────────────
export const ClinicStatus = {
  LEAD: "LEAD",
  INTAKE: "INTAKE",
  PROVISIONING: "PROVISIONING",
  PILOT: "PILOT",
  ACTIVE: "ACTIVE",
  PAUSED: "PAUSED",
  CHURNED: "CHURNED",
} as const;
export type ClinicStatus = (typeof ClinicStatus)[keyof typeof ClinicStatus];
export const clinicStatusSchema = z.nativeEnum(ClinicStatus);
export const CLINIC_STATUSES = Object.values(ClinicStatus);

// ── Plans ────────────────────────────────────────────────────────────────────
export const Plan = {
  STARTER: "STARTER",
  PROFESSIONAL: "PROFESSIONAL",
  MULTI_LOCATION: "MULTI_LOCATION",
  PILOT: "PILOT",
  NONE: "NONE",
} as const;
export type Plan = (typeof Plan)[keyof typeof Plan];
export const planSchema = z.nativeEnum(Plan);
export const PLANS = Object.values(Plan);

export const PLAN_LABELS: Record<Plan, string> = {
  STARTER: "Starter",
  PROFESSIONAL: "Professional",
  MULTI_LOCATION: "Multi-Location",
  PILOT: "Pilot",
  NONE: "None",
};

// ── Subscription status (mirrors Stripe's own vocabulary) ────────────────────
export const SubscriptionStatus = {
  trialing: "trialing",
  active: "active",
  past_due: "past_due",
  canceled: "canceled",
  incomplete: "incomplete",
  unpaid: "unpaid",
  paused: "paused",
} as const;
export type SubscriptionStatus =
  (typeof SubscriptionStatus)[keyof typeof SubscriptionStatus];
export const subscriptionStatusSchema = z.nativeEnum(SubscriptionStatus);

/** Statuses that count toward MRR / "is this clinic paying" reporting. */
export const REVENUE_STATUSES: SubscriptionStatus[] = [
  SubscriptionStatus.active,
  SubscriptionStatus.trialing,
];

// ── Billing interval ─────────────────────────────────────────────────────────
export const BillingInterval = {
  month: "month",
  year: "year",
} as const;
export type BillingInterval =
  (typeof BillingInterval)[keyof typeof BillingInterval];
export const billingIntervalSchema = z.nativeEnum(BillingInterval);

// ── Health outcomes ──────────────────────────────────────────────────────────
export const HealthOutcome = {
  OK: "OK",
  LOCKED: "LOCKED",
  DB_DOWN: "DB_DOWN",
  HTTP_ERROR: "HTTP_ERROR",
  UNREACHABLE: "UNREACHABLE",
} as const;
export type HealthOutcome = (typeof HealthOutcome)[keyof typeof HealthOutcome];
export const healthOutcomeSchema = z.nativeEnum(HealthOutcome);

// ── Incident kinds ───────────────────────────────────────────────────────────
export const IncidentKind = {
  DOWN: "DOWN",
  DB_DOWN: "DB_DOWN",
  LOCKED: "LOCKED",
  CERT_EXPIRING: "CERT_EXPIRING",
} as const;
export type IncidentKind = (typeof IncidentKind)[keyof typeof IncidentKind];
export const incidentKindSchema = z.nativeEnum(IncidentKind);

// ── Operator roles ───────────────────────────────────────────────────────────
export const Role = {
  OWNER: "OWNER",
  STAFF: "STAFF",
} as const;
export type Role = (typeof Role)[keyof typeof Role];
export const roleSchema = z.nativeEnum(Role);
