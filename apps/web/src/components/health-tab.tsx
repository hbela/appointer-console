import { useState } from "react";
import { RefreshCw, KeyRound } from "lucide-react";
import { HealthOutcome } from "@appointer/shared";
import {
  useClinicHealth,
  useCheckNow,
  type HealthCheckRow,
} from "../lib/monitoring.js";
import { Card, Button, Spinner, Badge, cn } from "./ui.js";
import { HEALTH_COLOR, HEALTH_LABELS, relative } from "../lib/format.js";

/**
 * Per-clinic health view (PRD §6.4): 24h/7d timeline, latency, outcome
 * breakdown, current key fingerprint, incident history and Check now.
 */
export function HealthTab({ clinicId }: { clinicId: string }) {
  const [range, setRange] = useState<"24h" | "7d">("24h");
  const { data, isLoading } = useClinicHealth(clinicId, range);
  const checkNow = useCheckNow(clinicId);

  if (isLoading || !data) {
    return (
      <div className="flex justify-center py-16">
        <Spinner className="text-sky-400" />
      </div>
    );
  }

  const { summary, checks, incidents, clinic } = data;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-lg border border-[var(--color-border)] p-0.5">
          {(["24h", "7d"] as const).map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              className={cn(
                "rounded-md px-3 py-1 text-sm",
                range === r
                  ? "bg-[var(--color-surface-2)] text-[var(--color-text)]"
                  : "text-[var(--color-muted)] hover:text-[var(--color-text)]",
              )}
            >
              {r === "24h" ? "24 hours" : "7 days"}
            </button>
          ))}
        </div>
        <Button
          variant="secondary"
          onClick={() => checkNow.mutate()}
          disabled={checkNow.isPending || !clinic.healthUrl}
          title={clinic.healthUrl ?? "No health URL configured"}
        >
          <RefreshCw size={16} className={checkNow.isPending ? "animate-spin" : ""} />
          Check now
        </Button>
      </div>

      {!clinic.monitoringEnabled && (
        <Card className="border-amber-500/30 bg-amber-500/5 p-4 text-sm">
          Monitoring is disabled for this clinic — it is not being polled. Enable it in
          the Overview tab.
        </Card>
      )}

      {/* ── Summary tiles ────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-sm text-[var(--color-muted)]">Uptime</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">
            {summary.uptimePct != null ? `${summary.uptimePct.toFixed(1)}%` : "—"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-sm text-[var(--color-muted)]">Avg latency</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">
            {summary.avgLatencyMs != null ? `${summary.avgLatencyMs} ms` : "—"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-sm text-[var(--color-muted)]">Checks</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{summary.total}</p>
        </Card>
        <Card className="p-4">
          <p className="text-sm text-[var(--color-muted)]">Current</p>
          <p className="mt-1 flex items-center gap-2 text-lg font-semibold">
            <span
              className={cn(
                "h-2.5 w-2.5 rounded-full",
                clinic.lastStatus ? HEALTH_COLOR[clinic.lastStatus] : "bg-slate-600",
              )}
            />
            {clinic.lastStatus ? HEALTH_LABELS[clinic.lastStatus] : "No data"}
          </p>
        </Card>
      </div>

      {/* ── Timeline ─────────────────────────────────────────────────────────── */}
      <Card className="p-5">
        <h3 className="mb-3 font-semibold">Timeline</h3>
        {checks.length === 0 ? (
          <p className="text-sm text-[var(--color-muted)]">
            No checks recorded in this window yet.
          </p>
        ) : (
          <>
            <div className="flex flex-wrap gap-0.5">
              {[...checks].reverse().map((c) => (
                <span
                  key={c.id}
                  className={cn("h-6 w-1.5 rounded-sm", HEALTH_COLOR[c.outcome])}
                  title={`${HEALTH_LABELS[c.outcome]} — ${new Date(c.checkedAt).toLocaleString()}${c.latencyMs != null ? ` (${c.latencyMs}ms)` : ""}`}
                />
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-3 text-xs text-[var(--color-muted)]">
              {Object.entries(summary.breakdown).map(([outcome, count]) => (
                <span key={outcome} className="flex items-center gap-1.5">
                  <span
                    className={cn(
                      "h-2 w-2 rounded-full",
                      HEALTH_COLOR[outcome as HealthOutcome],
                    )}
                  />
                  {HEALTH_LABELS[outcome as HealthOutcome]}: {count}
                </span>
              ))}
            </div>
          </>
        )}
      </Card>

      {/* ── Key fingerprint ──────────────────────────────────────────────────── */}
      <Card className="flex flex-wrap items-center gap-3 p-4">
        <KeyRound size={16} className="text-[var(--color-muted)]" />
        <span className="text-sm text-[var(--color-muted)]">Key fingerprint</span>
        <code className="rounded bg-[var(--color-surface-2)] px-2 py-1 text-xs">
          {summary.keyFingerprint ?? "—"}
        </code>
        <span className="text-xs text-[var(--color-muted)]">
          An unexpected fingerprint means the wrong database was restored, or the stack
          was unlocked with the wrong key.
        </span>
      </Card>

      {/* ── Recent checks ────────────────────────────────────────────────────── */}
      <Card>
        <h3 className="border-b border-[var(--color-border)] p-4 font-semibold">
          Recent checks
        </h3>
        <div className="max-h-80 overflow-y-auto">
          <table className="w-full text-sm">
            <tbody>
              {checks.slice(0, 50).map((c) => (
                <CheckRow key={c.id} check={c} />
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* ── Incident history ─────────────────────────────────────────────────── */}
      <Card>
        <h3 className="border-b border-[var(--color-border)] p-4 font-semibold">
          Incident history
        </h3>
        {incidents.length === 0 ? (
          <p className="p-4 text-sm text-[var(--color-muted)]">
            No incidents recorded for this clinic.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--color-border)]">
            {incidents.map((inc) => (
              <li key={inc.id} className="flex flex-wrap items-center gap-3 p-4 text-sm">
                <Badge
                  className={
                    inc.closedAt
                      ? "bg-slate-500/15 text-slate-300 ring-slate-500/30"
                      : "bg-rose-500/15 text-rose-300 ring-rose-500/30"
                  }
                >
                  {inc.kind}
                </Badge>
                <span className="text-[var(--color-muted)]">
                  opened {relative(inc.openedAt)}
                  {inc.closedAt ? ` · closed ${relative(inc.closedAt)}` : " · still open"}
                  {inc.acknowledgedAt ? " · acknowledged" : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function CheckRow({ check }: { check: HealthCheckRow }) {
  return (
    <tr className="border-b border-[var(--color-border)] last:border-0">
      <td className="px-4 py-2">
        <span className="flex items-center gap-2">
          <span
            className={cn("h-2 w-2 rounded-full", HEALTH_COLOR[check.outcome])}
          />
          {HEALTH_LABELS[check.outcome]}
        </span>
      </td>
      <td className="px-4 py-2 text-[var(--color-muted)]">
        {new Date(check.checkedAt).toLocaleTimeString()}
      </td>
      <td className="px-4 py-2 text-right tabular-nums text-[var(--color-muted)]">
        {check.httpStatus ?? "—"}
      </td>
      <td className="px-4 py-2 text-right tabular-nums text-[var(--color-muted)]">
        {check.latencyMs != null ? `${check.latencyMs} ms` : "—"}
      </td>
      <td className="max-w-56 truncate px-4 py-2 text-xs text-rose-400" title={check.error ?? ""}>
        {check.error ?? ""}
      </td>
    </tr>
  );
}
