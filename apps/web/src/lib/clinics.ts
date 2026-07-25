import {
  useQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import type { CreateClinicInput, UpdateClinicInput } from "@appointer/shared";
import { api } from "./api.js";
import type { Clinic, ChecklistItem } from "./types.js";

export interface ClinicListFilters {
  status?: string;
  plan?: string;
  search?: string;
}

function listQueryString(filters: ClinicListFilters): string {
  const params = new URLSearchParams();
  if (filters.status) params.set("status", filters.status);
  if (filters.plan) params.set("plan", filters.plan);
  if (filters.search) params.set("search", filters.search);
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export function useClinics(filters: ClinicListFilters = {}) {
  return useQuery({
    queryKey: ["clinics", filters],
    queryFn: () =>
      api.get<{ clinics: Clinic[] }>(`/api/clinics${listQueryString(filters)}`),
    select: (d) => d.clinics,
  });
}

export function useClinic(id: string | undefined) {
  return useQuery({
    queryKey: ["clinic", id],
    enabled: Boolean(id),
    queryFn: () => api.get<{ clinic: Clinic }>(`/api/clinics/${id}`),
    select: (d) => d.clinic,
  });
}

export function useCreateClinic() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateClinicInput) =>
      api.post<{ clinic: Clinic }>("/api/clinics", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["clinics"] }),
  });
}

export function useUpdateClinic(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateClinicInput) =>
      api.patch<{ clinic: Clinic }>(`/api/clinics/${id}`, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clinic", id] });
      qc.invalidateQueries({ queryKey: ["clinics"] });
    },
  });
}

export function useDeleteClinic() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`/api/clinics/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["clinics"] }),
  });
}

export function useChecklist(clinicId: string | undefined) {
  return useQuery({
    queryKey: ["checklist", clinicId],
    enabled: Boolean(clinicId),
    queryFn: () =>
      api.get<{ items: ChecklistItem[] }>(`/api/clinics/${clinicId}/checklist`),
    select: (d) => d.items,
  });
}

export function useUpdateChecklistItem(clinicId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { itemId: string; done?: boolean; note?: string | null }) =>
      api.patch<{ item: ChecklistItem }>(
        `/api/clinics/${clinicId}/checklist/${vars.itemId}`,
        { done: vars.done, note: vars.note },
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["checklist", clinicId] });
      qc.invalidateQueries({ queryKey: ["clinic", clinicId] });
    },
  });
}
