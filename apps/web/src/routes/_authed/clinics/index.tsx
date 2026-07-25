import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus, Search } from "lucide-react";
import {
  CLINIC_STATUSES,
  PLANS,
  PLAN_LABELS,
  type ClinicStatus,
} from "@appointer/shared";
import { useClinics } from "../../../lib/clinics.js";
import { Button, Badge, Card, Spinner, PageHeader, EmptyState } from "../../../components/ui.js";
import { Input, Select } from "../../../components/form.js";
import {
  STATUS_LABELS,
  STATUS_TINT,
  SUBSCRIPTION_TINT,
  HEALTH_COLOR,
  HEALTH_LABELS,
  euros,
  shortDate,
} from "../../../lib/format.js";
import type { Clinic } from "../../../lib/types.js";

export const Route = createFileRoute("/_authed/clinics/")({
  component: ClinicsListPage,
});

function HealthDot({ clinic }: { clinic: Clinic }) {
  if (!clinic.monitoringEnabled) {
    return <span className="text-xs text-[var(--color-muted)]">—</span>;
  }
  const outcome = clinic.lastStatus;
  const color = outcome ? HEALTH_COLOR[outcome] : "bg-slate-600";
  const label = outcome ? HEALTH_LABELS[outcome] : "No data";
  return (
    <span className="inline-flex items-center gap-2">
      <span className={`h-2.5 w-2.5 rounded-full ${color}`} />
      <span className="text-xs text-[var(--color-muted)]">{label}</span>
    </span>
  );
}

function ClinicsListPage() {
  const { user } = Route.useRouteContext();
  const [status, setStatus] = useState<string>("");
  const [plan, setPlan] = useState<string>("");
  const [search, setSearch] = useState("");

  const { data: clinics, isLoading } = useClinics({
    status: status || undefined,
    plan: plan || undefined,
    search: search || undefined,
  });

  return (
    <div>
      <PageHeader
        title="Clinics"
        subtitle="Every clinic, lead to live."
        actions={
          user.role === "OWNER" && (
            <Link to="/clinics/new">
              <Button>
                <Plus size={16} /> New clinic
              </Button>
            </Link>
          )
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-muted)]"
          />
          <Input
            placeholder="Search name or slug…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-64 pl-9"
          />
        </div>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-44">
          <option value="">All lifecycle</option>
          {CLINIC_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s as ClinicStatus]}
            </option>
          ))}
        </Select>
        <Select value={plan} onChange={(e) => setPlan(e.target.value)} className="w-44">
          <option value="">All plans</option>
          {PLANS.map((p) => (
            <option key={p} value={p}>
              {PLAN_LABELS[p]}
            </option>
          ))}
        </Select>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16">
          <Spinner className="text-sky-400" />
        </div>
      ) : !clinics || clinics.length === 0 ? (
        <EmptyState
          title="No clinics yet"
          hint={user.role === "OWNER" ? "Create the first one to get started." : undefined}
        />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--color-border)] text-left text-xs uppercase tracking-wide text-[var(--color-muted)]">
                  <th className="px-4 py-3 font-medium">Clinic</th>
                  <th className="px-4 py-3 font-medium">Lifecycle</th>
                  <th className="px-4 py-3 font-medium">Health</th>
                  <th className="px-4 py-3 font-medium">Plan</th>
                  <th className="px-4 py-3 font-medium">Subscription</th>
                  <th className="px-4 py-3 text-right font-medium">MRR</th>
                  <th className="px-4 py-3 font-medium">Go-live</th>
                </tr>
              </thead>
              <tbody>
                {clinics.map((c) => (
                  <tr
                    key={c.id}
                    className="border-b border-[var(--color-border)] last:border-0 hover:bg-[var(--color-surface-2)]"
                  >
                    <td className="px-4 py-3">
                      <Link
                        to="/clinics/$clinicId"
                        params={{ clinicId: c.id }}
                        className="block"
                      >
                        <span className="font-medium">{c.displayName}</span>
                        <span className="ml-2 text-xs text-[var(--color-muted)]">
                          {c.slug}
                        </span>
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <Badge className={STATUS_TINT[c.status]}>
                        {STATUS_LABELS[c.status]}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <HealthDot clinic={c} />
                    </td>
                    <td className="px-4 py-3">{PLAN_LABELS[c.plan]}</td>
                    <td className="px-4 py-3">
                      {c.subscription ? (
                        <Badge className={SUBSCRIPTION_TINT[c.subscription.status]}>
                          {c.subscription.status}
                        </Badge>
                      ) : (
                        <span className="text-xs text-[var(--color-muted)]">none</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {c.subscription ? euros(c.subscription.mrrCents) : "—"}
                    </td>
                    <td className="px-4 py-3 text-[var(--color-muted)]">
                      {shortDate(c.goLiveAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
