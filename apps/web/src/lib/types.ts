import type {
  ClinicStatus,
  Plan,
  SubscriptionStatus,
  HealthOutcome,
  ClinicLinks,
} from "@appointer/shared";

/** Client-side view of the API's clinic payloads. Dates arrive as ISO strings. */
export interface Subscription {
  id: string;
  clinicId: string;
  status: SubscriptionStatus;
  plan: Plan;
  interval: "month" | "year" | null;
  unitAmountCents: number | null;
  currency: string;
  mrrCents: number;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  trialEndsAt: string | null;
}

export interface ChecklistItem {
  id: string;
  clinicId: string;
  key: string;
  phase: number;
  label: string;
  order: number;
  blocksGoLive: boolean;
  done: boolean;
  doneAt: string | null;
  doneById: string | null;
  note: string | null;
}

export interface Clinic {
  id: string;
  slug: string;
  displayName: string;
  legalName: string | null;
  ownerName: string | null;
  ownerEmail: string | null;
  ownerPhone: string | null;
  country: string | null;
  timezone: string | null;
  domain: string | null;
  healthUrl: string | null;
  status: ClinicStatus;
  plan: Plan;
  goLiveAt: string | null;
  churnedAt: string | null;
  churnReason: string | null;
  links: ClinicLinks;
  monitoringEnabled: boolean;
  lastCheckAt: string | null;
  lastStatus: HealthOutcome | null;
  consecutiveFailures: number;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  subscription: Subscription | null;
  checklist?: ChecklistItem[];
}
