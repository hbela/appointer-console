import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  BillingInterval,
  ClinicStatus,
  Plan,
  SubscriptionStatus,
} from "@appointer/shared";
import { api } from "./api.js";

export interface BillingClinicRef {
  id: string;
  slug: string;
  displayName: string;
  status: ClinicStatus;
}

export interface SubscriptionRow {
  id: string;
  clinicId: string;
  clinic?: BillingClinicRef;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  stripePriceId: string | null;
  plan: Plan;
  status: SubscriptionStatus;
  interval: BillingInterval | null;
  unitAmountCents: number | null;
  currency: string;
  mrrCents: number;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  trialEndsAt: string | null;
  syncedAt: string;
}

export interface InvoiceRow {
  id: string;
  stripeInvoiceId: string;
  clinicId: string;
  clinic?: BillingClinicRef;
  amountDueCents: number;
  amountPaidCents: number;
  currency: string;
  status: string;
  hostedInvoiceUrl: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  dueDate: string | null;
  paidAt: string | null;
  attemptCount: number;
  createdAt: string;
}

export interface BillingSummary {
  totals: {
    mrrCents: number;
    arrCents: number;
    activeCount: number;
    trialingCount: number;
  };
  exceptions: {
    pastDue: SubscriptionRow[];
    trialEnding: SubscriptionRow[];
    cancelling: SubscriptionRow[];
  };
  recentInvoices: InvoiceRow[];
}

export function useBillingSummary() {
  return useQuery({
    queryKey: ["billing-summary"],
    queryFn: () => api.get<BillingSummary>("/api/billing/summary"),
  });
}

export function useSubscriptions() {
  return useQuery({
    queryKey: ["subscriptions"],
    queryFn: () => api.get<{ subscriptions: SubscriptionRow[] }>("/api/subscriptions"),
    select: (d) => d.subscriptions,
  });
}

export function useClinicBilling(clinicId: string) {
  return useQuery({
    queryKey: ["clinic-billing", clinicId],
    queryFn: () =>
      api.get<{
        subscription: SubscriptionRow | null;
        invoices: InvoiceRow[];
        stripeEnabled: boolean;
      }>(`/api/clinics/${clinicId}/billing`),
  });
}

export interface CheckoutInput {
  plan: Plan;
  interval: BillingInterval;
  includeSetupFee: boolean;
  trialDays?: number;
}

export function useCreateCheckoutLink(clinicId: string) {
  return useMutation({
    mutationFn: (input: CheckoutInput) =>
      api.post<{ url: string; sessionId: string }>(
        `/api/clinics/${clinicId}/billing/checkout`,
        input,
      ),
  });
}

export function useBillingPortalLink(clinicId: string) {
  return useMutation({
    mutationFn: () =>
      api.post<{ url: string }>(`/api/clinics/${clinicId}/billing/portal`),
  });
}

export function useResyncClinicBilling(clinicId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api.post<{ subscriptions: number; invoices: number }>(
        `/api/clinics/${clinicId}/billing/resync`,
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clinic-billing", clinicId] });
      qc.invalidateQueries({ queryKey: ["clinic", clinicId] });
      qc.invalidateQueries({ queryKey: ["billing-summary"] });
    },
  });
}

export function useResyncAllBilling() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ clinics: number }>("/api/billing/resync"),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["billing-summary"] });
      qc.invalidateQueries({ queryKey: ["subscriptions"] });
    },
  });
}
