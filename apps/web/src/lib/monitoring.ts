import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { ClinicStatus, HealthOutcome, IncidentKind } from "@appointer/shared";
import { api } from "./api.js";

export interface IncidentClinic {
  id: string;
  slug: string;
  displayName: string;
}

export interface Incident {
  id: string;
  clinicId: string;
  clinic?: IncidentClinic;
  kind: IncidentKind;
  openedAt: string;
  closedAt: string | null;
  lastOutcome: HealthOutcome | null;
  notifiedAt: string | null;
  acknowledgedAt: string | null;
  acknowledgedById: string | null;
  note: string | null;
}

export interface DashboardClinic {
  id: string;
  slug: string;
  displayName: string;
  status: ClinicStatus;
  lastStatus: HealthOutcome | null;
  lastCheckAt: string | null;
  consecutiveFailures: number;
  healthUrl: string | null;
  uptimePct24h: number | null;
  medianLatencyMs: number | null;
}

export interface DashboardSummary {
  counters: { up: number; down: number; locked: number; noData: number };
  incidents: Incident[];
  clinics: DashboardClinic[];
  business: { activeClinics: number; mrrCents: number; pastDueCount: number };
  generatedAt: string;
}

/** The fleet dashboard auto-refreshes on a 30s interval (PRD §6.2). */
export function useDashboard() {
  return useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api.get<DashboardSummary>("/api/dashboard/summary"),
    refetchInterval: 30_000,
  });
}

export function useAckIncident() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api.post<{ incident: Incident }>(`/api/incidents/${id}/ack`, {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["incidents"] });
    },
  });
}

export interface HealthCheckRow {
  id: string;
  clinicId: string;
  checkedAt: string;
  outcome: HealthOutcome;
  httpStatus: number | null;
  db: string | null;
  encryption: string | null;
  keyFingerprint: string | null;
  latencyMs: number | null;
  error: string | null;
}

export interface ClinicHealth {
  clinic: {
    id: string;
    slug: string;
    displayName: string;
    healthUrl: string | null;
    monitoringEnabled: boolean;
    lastStatus: HealthOutcome | null;
    lastCheckAt: string | null;
    consecutiveFailures: number;
  };
  range: "24h" | "7d";
  summary: {
    total: number;
    uptimePct: number | null;
    avgLatencyMs: number | null;
    breakdown: Record<string, number>;
    keyFingerprint: string | null;
  };
  checks: HealthCheckRow[];
  incidents: Incident[];
}

export function useClinicHealth(clinicId: string, range: "24h" | "7d") {
  return useQuery({
    queryKey: ["clinic-health", clinicId, range],
    queryFn: () =>
      api.get<ClinicHealth>(`/api/clinics/${clinicId}/health?range=${range}`),
    refetchInterval: 60_000,
  });
}

/** Manual "Check now" — probes immediately and refreshes the views it affects. */
export function useCheckNow(clinicId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api.post<{ check: HealthCheckRow }>(`/api/clinics/${clinicId}/check`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clinic-health", clinicId] });
      qc.invalidateQueries({ queryKey: ["clinic", clinicId] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}
