import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { Plan, Role } from "@appointer/shared";
import { api } from "./api.js";

export interface ConsoleSettings {
  alertEmailTo: string | null;
  healthPollMinutes: number;
  healthRetentionDays: number;
  alertWebhookUrl: string | null;
}

export interface EnvironmentInfo {
  nodeEnv: string;
  webOrigin: string;
  mailerConfigured: boolean;
  alertEmailFrom: string;
  stripeEnabled: boolean;
  stripeLiveMode: boolean;
  stripeWebhookConfigured: boolean;
  sentryConfigured: boolean;
}

export function useSettings() {
  return useQuery({
    queryKey: ["settings"],
    queryFn: () =>
      api.get<{ settings: ConsoleSettings; environment: EnvironmentInfo }>(
        "/api/settings",
      ),
  });
}

export function useUpdateSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<ConsoleSettings>) =>
      api.patch<{ settings: ConsoleSettings }>("/api/settings", patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["settings"] }),
  });
}

export interface OperatorUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  banned: boolean;
  createdAt?: string;
}

export function useUsers(enabled: boolean) {
  return useQuery({
    queryKey: ["users"],
    enabled,
    queryFn: () => api.get<{ users: OperatorUser[] }>("/api/users"),
    select: (d) => d.users,
  });
}

export function useCreateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { email: string; name: string; role: Role }) =>
      api.post<{ user: OperatorUser; temporaryPassword: string }>(
        "/api/users",
        input,
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["users"] }),
  });
}

export function useUpdateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; role?: Role; banned?: boolean }) =>
      api.patch<{ user: OperatorUser }>(`/api/users/${vars.id}`, {
        role: vars.role,
        banned: vars.banned,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["users"] }),
  });
}

export interface PriceValidation {
  plan: Plan;
  interval: "month" | "year" | "one_time";
  priceId: string;
  ok: boolean;
  active?: boolean;
  unitAmountCents?: number | null;
  currency?: string;
  recurringInterval?: string | null;
  error?: string;
}

export function usePriceConfig() {
  return useQuery({
    queryKey: ["billing-prices"],
    queryFn: () =>
      api.get<{ stripeEnabled: boolean; prices: PriceValidation[] }>(
        "/api/billing/prices",
      ),
  });
}

export interface StripeEventRow {
  id: string;
  type: string;
  receivedAt: string;
  processedAt: string | null;
  error: string | null;
}

export function useStripeEvents() {
  return useQuery({
    queryKey: ["stripe-events"],
    queryFn: () =>
      api.get<{ recent: StripeEventRow[]; failed: StripeEventRow[] }>(
        "/api/settings/stripe-events",
      ),
  });
}

export interface AuditEntry {
  id: string;
  actorId: string | null;
  actor: { id: string; name: string; email: string } | null;
  action: string;
  entity: string;
  entityId: string | null;
  meta: Record<string, unknown>;
  createdAt: string;
}

export function useAuditLog(params: {
  entity?: string;
  entityId?: string;
  limit?: number;
}) {
  const qs = new URLSearchParams();
  if (params.entity) qs.set("entity", params.entity);
  if (params.entityId) qs.set("entityId", params.entityId);
  if (params.limit) qs.set("limit", String(params.limit));
  const query = qs.toString();
  return useQuery({
    queryKey: ["audit", params],
    queryFn: () =>
      api.get<{ entries: AuditEntry[] }>(`/api/audit${query ? `?${query}` : ""}`),
    select: (d) => d.entries,
  });
}
