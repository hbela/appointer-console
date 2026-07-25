import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ExternalLink, Trash2 } from "lucide-react";
import {
  CLINIC_STATUSES,
  PLANS,
  PLAN_LABELS,
  ClinicStatus,
  type ClinicStatus as ClinicStatusT,
} from "@appointer/shared";
import { useClinic, useUpdateClinic, useDeleteClinic } from "../../../lib/clinics.js";
import { ApiError } from "../../../lib/api.js";
import { Button, Badge, Card, Spinner, cn } from "../../../components/ui.js";
import { Field, Input, Select, Textarea } from "../../../components/form.js";
import { ChecklistPanel } from "../../../components/checklist-panel.js";
import { HealthTab } from "../../../components/health-tab.js";
import { SubscriptionTab } from "../../../components/subscription-tab.js";
import { useAuditLog } from "../../../lib/settings.js";
import { STATUS_LABELS, STATUS_TINT, shortDate, relative } from "../../../lib/format.js";
import type { Clinic } from "../../../lib/types.js";

export const Route = createFileRoute("/_authed/clinics/$clinicId")({
  component: ClinicDetailPage,
});

type Tab = "overview" | "onboarding" | "notes" | "health" | "subscription";

const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "health", label: "Health" },
  { id: "subscription", label: "Subscription" },
  { id: "onboarding", label: "Onboarding" },
  { id: "notes", label: "Notes" },
];

function ClinicDetailPage() {
  const { clinicId } = Route.useParams();
  const { user } = Route.useRouteContext();
  const { data: clinic, isLoading } = useClinic(clinicId);
  const [tab, setTab] = useState<Tab>("overview");

  if (isLoading) {
    return (
      <div className="flex justify-center py-16">
        <Spinner className="text-sky-400" />
      </div>
    );
  }
  if (!clinic) {
    return <p className="text-[var(--color-muted)]">Clinic not found.</p>;
  }

  const isOwner = user.role === "OWNER";

  return (
    <div>
      <Link
        to="/clinics"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-[var(--color-muted)] hover:text-[var(--color-text)]"
      >
        <ArrowLeft size={16} /> Back to clinics
      </Link>

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{clinic.displayName}</h1>
        <span className="text-sm text-[var(--color-muted)]">{clinic.slug}</span>
        <Badge className={STATUS_TINT[clinic.status]}>{STATUS_LABELS[clinic.status]}</Badge>
      </div>

      <div className="mb-6 flex gap-1 border-b border-[var(--color-border)]">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              "border-b-2 px-4 py-2 text-sm font-medium transition-colors",
              tab === t.id
                ? "border-sky-500 text-[var(--color-text)]"
                : "border-transparent text-[var(--color-muted)] hover:text-[var(--color-text)]",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "overview" && <OverviewTab clinic={clinic} canEdit={isOwner} />}
      {tab === "onboarding" && (
        <ChecklistPanel clinicId={clinic.id} items={clinic.checklist ?? []} />
      )}
      {tab === "notes" && (
        <div className="space-y-4">
          <NotesTab clinic={clinic} />
          <AuditTrail clinicId={clinic.id} />
        </div>
      )}
      {tab === "health" && <HealthTab clinicId={clinic.id} />}
      {tab === "subscription" && (
        <SubscriptionTab clinicId={clinic.id} canManage={isOwner} />
      )}
    </div>
  );
}

function Placeholder({ milestone, feature }: { milestone: string; feature: string }) {
  return (
    <Card className="p-10 text-center">
      <p className="font-medium">{feature}</p>
      <p className="mt-1 text-sm text-[var(--color-muted)]">Arrives in {milestone}.</p>
    </Card>
  );
}

// ── Overview ───────────────────────────────────────────────────────────────────

const LINK_FIELDS: { key: keyof NonNullable<Clinic["links"]>; label: string }[] = [
  { key: "sentryApi", label: "Sentry (API)" },
  { key: "sentryWeb", label: "Sentry (Web)" },
  { key: "uptimeRobot", label: "UptimeRobot" },
  { key: "healthchecksIo", label: "healthchecks.io" },
  { key: "coolifyResource", label: "Coolify resource" },
  { key: "n8nWebhookPrefix", label: "n8n webhook prefix" },
  { key: "retellAgentId", label: "Retell agent_id" },
  { key: "retellLlmId", label: "Retell llm_id" },
];

function DefinitionRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2">
      <dt className="text-sm text-[var(--color-muted)]">{label}</dt>
      <dd className="max-w-[60%] break-words text-right text-sm">{value || "—"}</dd>
    </div>
  );
}

function OverviewTab({ clinic, canEdit }: { clinic: Clinic; canEdit: boolean }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return <EditForm clinic={clinic} onDone={() => setEditing(false)} />;
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-semibold">Identity</h3>
          {canEdit && (
            <Button variant="secondary" onClick={() => setEditing(true)}>
              Edit
            </Button>
          )}
        </div>
        <dl className="divide-y divide-[var(--color-border)]">
          <DefinitionRow label="Legal name" value={clinic.legalName} />
          <DefinitionRow label="Plan" value={PLAN_LABELS[clinic.plan]} />
          <DefinitionRow label="Country" value={clinic.country} />
          <DefinitionRow label="Timezone" value={clinic.timezone} />
          <DefinitionRow
            label="Domain"
            value={
              clinic.domain ? (
                <a
                  href={`https://${clinic.domain}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sky-400 hover:underline"
                >
                  {clinic.domain}
                </a>
              ) : null
            }
          />
          <DefinitionRow label="Health URL" value={clinic.healthUrl} />
          <DefinitionRow label="Monitoring" value={clinic.monitoringEnabled ? "Enabled" : "Off"} />
          <DefinitionRow label="Go-live" value={shortDate(clinic.goLiveAt)} />
          {clinic.status === ClinicStatus.CHURNED && (
            <DefinitionRow label="Churn reason" value={clinic.churnReason} />
          )}
        </dl>
      </Card>

      <Card className="p-5">
        <h3 className="mb-3 font-semibold">Business contact</h3>
        <dl className="divide-y divide-[var(--color-border)]">
          <DefinitionRow label="Owner" value={clinic.ownerName} />
          <DefinitionRow
            label="Email"
            value={
              clinic.ownerEmail ? (
                <a href={`mailto:${clinic.ownerEmail}`} className="text-sky-400 hover:underline">
                  {clinic.ownerEmail}
                </a>
              ) : null
            }
          />
          <DefinitionRow label="Phone" value={clinic.ownerPhone} />
        </dl>
      </Card>

      <Card className="p-5 lg:col-span-2">
        <h3 className="mb-3 font-semibold">Reference links</h3>
        <p className="mb-3 text-sm text-[var(--color-muted)]">
          Where everything for this clinic lives.
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {LINK_FIELDS.map(({ key, label }) => {
            const value = clinic.links?.[key];
            if (!value) return null;
            const isUrl = /^https?:\/\//.test(value);
            return (
              <div
                key={key}
                className="flex items-center justify-between gap-3 rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm"
              >
                <span className="text-[var(--color-muted)]">{label}</span>
                {isUrl ? (
                  <a
                    href={value}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-sky-400 hover:underline"
                  >
                    open <ExternalLink size={13} />
                  </a>
                ) : (
                  <code className="text-xs">{value}</code>
                )}
              </div>
            );
          })}
          {LINK_FIELDS.every(({ key }) => !clinic.links?.[key]) && (
            <p className="text-sm text-[var(--color-muted)]">No links recorded yet.</p>
          )}
        </div>
      </Card>
    </div>
  );
}

// ── Edit form (OWNER) ────────────────────────────────────────────────────────

function EditForm({ clinic, onDone }: { clinic: Clinic; onDone: () => void }) {
  const update = useUpdateClinic(clinic.id);
  const navigate = useNavigate();
  const del = useDeleteClinic();
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    displayName: clinic.displayName,
    legalName: clinic.legalName ?? "",
    ownerName: clinic.ownerName ?? "",
    ownerEmail: clinic.ownerEmail ?? "",
    ownerPhone: clinic.ownerPhone ?? "",
    country: clinic.country ?? "",
    timezone: clinic.timezone ?? "",
    domain: clinic.domain ?? "",
    healthUrl: clinic.healthUrl ?? "",
    status: clinic.status as ClinicStatusT,
    plan: clinic.plan as string,
    monitoringEnabled: clinic.monitoringEnabled,
    churnReason: clinic.churnReason ?? "",
  });

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await update.mutateAsync({
        displayName: form.displayName,
        legalName: form.legalName || null,
        ownerName: form.ownerName || null,
        ownerEmail: form.ownerEmail || null,
        ownerPhone: form.ownerPhone || null,
        country: form.country || null,
        timezone: form.timezone || null,
        domain: form.domain || null,
        healthUrl: form.healthUrl || null,
        status: form.status,
        plan: form.plan as never,
        monitoringEnabled: form.monitoringEnabled,
        churnReason: form.churnReason || null,
      });
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Update failed");
    }
  }

  async function onDelete() {
    if (!confirm(`Delete ${clinic.displayName}? This soft-deletes the record.`)) return;
    try {
      await del.mutateAsync(clinic.id);
      await navigate({ to: "/clinics" });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Delete failed");
    }
  }

  return (
    <form onSubmit={onSubmit}>
      <Card className="space-y-5 p-6">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label="Display name" htmlFor="displayName">
            <Input id="displayName" value={form.displayName} onChange={(e) => set("displayName", e.target.value)} />
          </Field>
          <Field label="Legal name" htmlFor="legalName">
            <Input id="legalName" value={form.legalName} onChange={(e) => set("legalName", e.target.value)} />
          </Field>
          <Field label="Domain" htmlFor="domain">
            <Input id="domain" value={form.domain} onChange={(e) => set("domain", e.target.value)} />
          </Field>
          <Field label="Health URL" htmlFor="healthUrl">
            <Input id="healthUrl" value={form.healthUrl} onChange={(e) => set("healthUrl", e.target.value)} />
          </Field>
          <Field label="Country" htmlFor="country">
            <Input id="country" value={form.country} onChange={(e) => set("country", e.target.value)} />
          </Field>
          <Field label="Timezone" htmlFor="timezone">
            <Input id="timezone" value={form.timezone} onChange={(e) => set("timezone", e.target.value)} />
          </Field>
          <Field label="Owner name" htmlFor="ownerName">
            <Input id="ownerName" value={form.ownerName} onChange={(e) => set("ownerName", e.target.value)} />
          </Field>
          <Field label="Owner email" htmlFor="ownerEmail">
            <Input id="ownerEmail" type="email" value={form.ownerEmail} onChange={(e) => set("ownerEmail", e.target.value)} />
          </Field>
          <Field label="Owner phone" htmlFor="ownerPhone">
            <Input id="ownerPhone" value={form.ownerPhone} onChange={(e) => set("ownerPhone", e.target.value)} />
          </Field>
          <Field label="Lifecycle status" htmlFor="status">
            <Select
              id="status"
              value={form.status}
              onChange={(e) => set("status", e.target.value as ClinicStatusT)}
            >
              {CLINIC_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s as ClinicStatusT]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Plan" htmlFor="plan">
            <Select id="plan" value={form.plan} onChange={(e) => set("plan", e.target.value)}>
              {PLANS.map((p) => (
                <option key={p} value={p}>
                  {PLAN_LABELS[p]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Monitoring" htmlFor="monitoringEnabled">
            <label className="flex h-[38px] items-center gap-2 text-sm">
              <input
                id="monitoringEnabled"
                type="checkbox"
                checked={form.monitoringEnabled}
                onChange={(e) => set("monitoringEnabled", e.target.checked)}
                className="h-4 w-4"
              />
              Poll this clinic's health
            </label>
          </Field>
        </div>

        {form.status === ClinicStatus.CHURNED && (
          <Field
            label="Churn reason"
            htmlFor="churnReason"
            hint="Required when moving a clinic to Churned."
          >
            <Input id="churnReason" value={form.churnReason} onChange={(e) => set("churnReason", e.target.value)} />
          </Field>
        )}

        {error && <p className="text-sm text-rose-400">{error}</p>}

        <div className="flex items-center justify-between border-t border-[var(--color-border)] pt-5">
          <Button type="button" variant="danger" onClick={onDelete} disabled={del.isPending}>
            <Trash2 size={16} /> Delete
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={onDone}>
              Cancel
            </Button>
            <Button type="submit" disabled={update.isPending}>
              {update.isPending ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </div>
      </Card>
    </form>
  );
}

// ── Notes ──────────────────────────────────────────────────────────────────────

function NotesTab({ clinic }: { clinic: Clinic }) {
  const update = useUpdateClinic(clinic.id);
  const [notes, setNotes] = useState(clinic.notes ?? "");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSave() {
    setError(null);
    setSaved(false);
    try {
      await update.mutateAsync({ notes });
      setSaved(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Save failed");
    }
  }

  return (
    <Card className="space-y-3 p-5">
      <h3 className="font-semibold">Notes</h3>
      <p className="text-sm text-[var(--color-muted)]">
        Last updated {relative(clinic.updatedAt)}.
      </p>
      <Textarea
        value={notes}
        onChange={(e) => {
          setNotes(e.target.value);
          setSaved(false);
        }}
        className="min-h-48"
        placeholder="Markdown free-text…"
      />
      {error && <p className="text-sm text-rose-400">{error}</p>}
      <div className="flex items-center gap-3">
        <Button onClick={onSave} disabled={update.isPending}>
          {update.isPending ? "Saving…" : "Save notes"}
        </Button>
        {saved && <span className="text-sm text-emerald-400">Saved</span>}
      </div>
    </Card>
  );
}

/** The clinic's audit trail — who changed what, and when (PRD §6.4 Notes). */
function AuditTrail({ clinicId }: { clinicId: string }) {
  const { data: entries, isLoading } = useAuditLog({
    entityId: clinicId,
    limit: 50,
  });

  return (
    <Card>
      <h3 className="border-b border-[var(--color-border)] p-4 font-semibold">
        Audit trail
      </h3>
      {isLoading ? (
        <div className="p-4">
          <Spinner className="text-sky-400" />
        </div>
      ) : !entries || entries.length === 0 ? (
        <p className="p-4 text-sm text-[var(--color-muted)]">
          No recorded changes yet.
        </p>
      ) : (
        <ul className="divide-y divide-[var(--color-border)]">
          {entries.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3 text-sm">
              <code className="rounded bg-[var(--color-surface-2)] px-1.5 py-0.5 text-xs">
                {e.action}
              </code>
              <span className="text-[var(--color-muted)]">
                {e.actor?.email ?? "system"}
              </span>
              <span className="ml-auto text-xs text-[var(--color-muted)]">
                {relative(e.createdAt)}
              </span>
              {Object.keys(e.meta ?? {}).length > 0 && (
                <span className="w-full truncate text-xs text-[var(--color-muted)]">
                  {JSON.stringify(e.meta)}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
