import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCircle2, ShieldAlert, Activity } from "lucide-react";
import { HealthOutcome } from "@appointer/shared";
import { useDashboard, useAckIncident, type DashboardClinic } from "../../lib/monitoring.js";
import { Card, Badge, Spinner, Button, PageHeader, cn } from "../../components/ui.js";
import {
  HEALTH_COLOR,
  HEALTH_LABELS,
  STATUS_LABELS,
  STATUS_TINT,
  euros,
  relative,
} from "../../lib/format.js";

export const Route = createFileRoute("/_authed/")({
  component: DashboardPage,
});

const COUNTER_STYLES = {
  up: { label: "Up", dot: "bg-emerald-500", filter: HealthOutcome.OK },
  down: { label: "Down", dot: "bg-rose-500", filter: "DOWN" },
  locked: { label: "Locked", dot: "bg-purple-500", filter: HealthOutcome.LOCKED },
  noData: { label: "No data", dot: "bg-slate-500", filter: "NONE" },
} as const;

function humanAge(iso: string): string {
  const mins = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h ${mins % 60} min`;
  return `${Math.floor(hours / 24)} d ${hours % 24} h`;
}

function DashboardPage() {
  const { data, isLoading } = useDashboard();
  const ack = useAckIncident();

  if (isLoading || !data) {
    return (
      <div className="flex justify-center py-16">
        <Spinner className="text-sky-400" />
      </div>
    );
  }

  const { counters, incidents, clinics, business } = data;

  return (
    <div>
      <PageHeader
        title="Fleet"
        subtitle={`Updated ${relative(data.generatedAt)} · auto-refreshes every 30s`}
      />

      {/* ── Status counters ─────────────────────────────────────────────────── */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(Object.keys(COUNTER_STYLES) as (keyof typeof COUNTER_STYLES)[]).map((key) => (
          <Card key={key} className="p-4">
            <div className="flex items-center gap-2">
              <span className={cn("h-2.5 w-2.5 rounded-full", COUNTER_STYLES[key].dot)} />
              <span className="text-sm text-[var(--color-muted)]">
                {COUNTER_STYLES[key].label}
              </span>
            </div>
            <p className="mt-1 text-3xl font-semibold tabular-nums">{counters[key]}</p>
          </Card>
        ))}
      </div>

      {/* ── Open incidents ──────────────────────────────────────────────────── */}
      <section className="mb-6">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--color-muted)]">
          Open incidents
        </h2>
        {incidents.length === 0 ? (
          <Card className="flex items-center gap-3 p-5">
            <CheckCircle2 size={20} className="text-emerald-400" />
            <div>
              <p className="font-medium">All clear</p>
              <p className="text-sm text-[var(--color-muted)]">
                No open incidents across the fleet.
              </p>
            </div>
          </Card>
        ) : (
          <Card>
            <ul className="divide-y divide-[var(--color-border)]">
              {incidents.map((inc) => (
                <li key={inc.id} className="flex flex-wrap items-center gap-3 p-4">
                  <ShieldAlert
                    size={18}
                    className={
                      inc.kind === "LOCKED" ? "text-purple-400" : "text-rose-400"
                    }
                  />
                  <div className="min-w-0 flex-1">
                    <Link
                      to="/clinics/$clinicId"
                      params={{ clinicId: inc.clinicId }}
                      className="font-medium hover:underline"
                    >
                      {inc.clinic?.displayName ?? inc.clinicId}
                    </Link>
                    <span className="ml-2 text-sm text-[var(--color-muted)]">
                      {inc.kind} · {humanAge(inc.openedAt)}
                      {inc.acknowledgedAt && " · acknowledged"}
                    </span>
                    {inc.kind === "LOCKED" && (
                      <p className="mt-0.5 text-xs text-purple-300">
                        Stack is up but bookings touching patient data fail — needs the
                        master key.
                      </p>
                    )}
                  </div>
                  {!inc.acknowledgedAt && (
                    <Button
                      variant="secondary"
                      onClick={() => ack.mutate(inc.id)}
                      disabled={ack.isPending}
                    >
                      Acknowledge
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>

      {/* ── Clinic grid ─────────────────────────────────────────────────────── */}
      <section className="mb-6">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--color-muted)]">
          Monitored clinics
        </h2>
        {clinics.length === 0 ? (
          <Card className="p-6 text-center text-sm text-[var(--color-muted)]">
            No clinics have monitoring enabled yet. Enable it on a clinic to start
            polling its health endpoint.
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {clinics.map((c) => (
              <ClinicCard key={c.id} clinic={c} />
            ))}
          </div>
        )}
      </section>

      {/* ── Business strip ──────────────────────────────────────────────────── */}
      <Card className="flex flex-wrap items-center gap-x-8 gap-y-2 p-4 text-sm">
        <span className="flex items-center gap-2 text-[var(--color-muted)]">
          <Activity size={16} /> Business
        </span>
        <span>
          <span className="text-[var(--color-muted)]">Active clinics</span>{" "}
          <span className="font-semibold tabular-nums">{business.activeClinics}</span>
        </span>
        <span>
          <span className="text-[var(--color-muted)]">MRR</span>{" "}
          <span className="font-semibold tabular-nums">{euros(business.mrrCents)}</span>
        </span>
        <span>
          <span className="text-[var(--color-muted)]">Past due</span>{" "}
          <span
            className={cn(
              "font-semibold tabular-nums",
              business.pastDueCount > 0 && "text-rose-400",
            )}
          >
            {business.pastDueCount}
          </span>
        </span>
      </Card>
    </div>
  );
}

function ClinicCard({ clinic }: { clinic: DashboardClinic }) {
  const outcome = clinic.lastStatus;
  return (
    <Link to="/clinics/$clinicId" params={{ clinicId: clinic.id }}>
      <Card className="p-4 transition-colors hover:border-sky-600">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "h-2.5 w-2.5 shrink-0 rounded-full",
                outcome ? HEALTH_COLOR[outcome] : "bg-slate-600",
              )}
            />
            <span className="font-medium">{clinic.displayName}</span>
          </div>
          <Badge className={STATUS_TINT[clinic.status]}>
            {STATUS_LABELS[clinic.status]}
          </Badge>
        </div>

        <p className="mt-1 text-sm text-[var(--color-muted)]">
          {outcome ? HEALTH_LABELS[outcome] : "No data"} · seen{" "}
          {relative(clinic.lastCheckAt)}
        </p>

        <div className="mt-3 flex gap-4 text-xs text-[var(--color-muted)]">
          <span>
            24h uptime{" "}
            <span className="font-medium text-[var(--color-text)] tabular-nums">
              {clinic.uptimePct24h != null ? `${clinic.uptimePct24h.toFixed(1)}%` : "—"}
            </span>
          </span>
          <span>
            median{" "}
            <span className="font-medium text-[var(--color-text)] tabular-nums">
              {clinic.medianLatencyMs != null ? `${clinic.medianLatencyMs} ms` : "—"}
            </span>
          </span>
        </div>
      </Card>
    </Link>
  );
}
