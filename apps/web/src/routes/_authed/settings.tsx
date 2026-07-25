import { useState, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Check, X, RefreshCw, UserPlus, Copy } from "lucide-react";
import { PLAN_LABELS, Role, type Role as RoleT } from "@appointer/shared";
import {
  useSettings,
  useUpdateSettings,
  useUsers,
  useCreateUser,
  useUpdateUser,
  usePriceConfig,
  useStripeEvents,
  type EnvironmentInfo,
} from "../../lib/settings.js";
import { useResyncAllBilling } from "../../lib/billing.js";
import { ApiError } from "../../lib/api.js";
import { Card, Button, Badge, Spinner, PageHeader, cn } from "../../components/ui.js";
import { Field, Input, Select } from "../../components/form.js";
import { euros, relative } from "../../lib/format.js";

export const Route = createFileRoute("/_authed/settings")({
  component: SettingsPage,
});

function SettingsPage() {
  const { user } = Route.useRouteContext();
  const isOwner = user.role === "OWNER";
  const { data, isLoading } = useSettings();

  if (isLoading || !data) {
    return (
      <div className="flex justify-center py-16">
        <Spinner className="text-sky-400" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        subtitle={isOwner ? undefined : "Read-only — settings changes require the OWNER role."}
      />
      <AlertSettings canEdit={isOwner} />
      <EnvironmentCard env={data.environment} />
      <PriceConfigCard canEdit={isOwner} />
      <StripeEventsCard />
      {isOwner && <UsersCard currentUserId={user.id} />}
    </div>
  );
}

// ── Alerts + poller ──────────────────────────────────────────────────────────

function AlertSettings({ canEdit }: { canEdit: boolean }) {
  const { data } = useSettings();
  const update = useUpdateSettings();
  const [form, setForm] = useState({
    alertEmailTo: "",
    alertWebhookUrl: "",
    healthPollMinutes: 5,
    healthRetentionDays: 90,
  });
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setForm({
      alertEmailTo: data.settings.alertEmailTo ?? "",
      alertWebhookUrl: data.settings.alertWebhookUrl ?? "",
      healthPollMinutes: data.settings.healthPollMinutes,
      healthRetentionDays: data.settings.healthRetentionDays,
    });
  }, [data]);

  async function save() {
    setError(null);
    setSaved(false);
    try {
      await update.mutateAsync({
        alertEmailTo: form.alertEmailTo.trim() || null,
        alertWebhookUrl: form.alertWebhookUrl.trim() || null,
        healthPollMinutes: Number(form.healthPollMinutes),
        healthRetentionDays: Number(form.healthRetentionDays),
      });
      setSaved(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Save failed");
    }
  }

  return (
    <Card className="p-5">
      <h2 className="mb-1 font-semibold">Alerts & monitoring</h2>
      <p className="mb-4 text-sm text-[var(--color-muted)]">
        Applied at runtime — the poller picks up a new interval on its next tick, no
        redeploy needed.
      </p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field
          label="Alert email recipient"
          htmlFor="alertEmailTo"
          hint="Where incident emails go. Empty disables email alerts."
        >
          <Input
            id="alertEmailTo"
            type="email"
            disabled={!canEdit}
            value={form.alertEmailTo}
            onChange={(e) => setForm((f) => ({ ...f, alertEmailTo: e.target.value }))}
          />
        </Field>
        <Field
          label="Alert webhook (optional)"
          htmlFor="alertWebhookUrl"
          hint="n8n relay for the same incident events."
        >
          <Input
            id="alertWebhookUrl"
            disabled={!canEdit}
            value={form.alertWebhookUrl}
            onChange={(e) => setForm((f) => ({ ...f, alertWebhookUrl: e.target.value }))}
          />
        </Field>
        <Field label="Poll interval (minutes)" htmlFor="pollMinutes">
          <Input
            id="pollMinutes"
            type="number"
            min={1}
            max={1440}
            disabled={!canEdit}
            value={form.healthPollMinutes}
            onChange={(e) =>
              setForm((f) => ({ ...f, healthPollMinutes: Number(e.target.value) }))
            }
          />
        </Field>
        <Field
          label="Health retention (days)"
          htmlFor="retentionDays"
          hint="Older checks are pruned daily."
        >
          <Input
            id="retentionDays"
            type="number"
            min={1}
            max={3650}
            disabled={!canEdit}
            value={form.healthRetentionDays}
            onChange={(e) =>
              setForm((f) => ({ ...f, healthRetentionDays: Number(e.target.value) }))
            }
          />
        </Field>
      </div>
      {error && <p className="mt-3 text-sm text-rose-400">{error}</p>}
      {canEdit && (
        <div className="mt-4 flex items-center gap-3">
          <Button onClick={save} disabled={update.isPending}>
            {update.isPending ? "Saving…" : "Save settings"}
          </Button>
          {saved && <span className="text-sm text-emerald-400">Saved</span>}
        </div>
      )}
    </Card>
  );
}

// ── Environment (read-only) ──────────────────────────────────────────────────

function StatusPill({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className="flex items-center gap-2 text-sm">
      {ok ? (
        <Check size={15} className="text-emerald-400" />
      ) : (
        <X size={15} className="text-[var(--color-muted)]" />
      )}
      {label}
    </span>
  );
}

function EnvironmentCard({ env }: { env: EnvironmentInfo }) {
  return (
    <Card className="p-5">
      <h2 className="mb-1 font-semibold">Environment</h2>
      <p className="mb-4 text-sm text-[var(--color-muted)]">
        How this process is configured. Change these with environment variables and a
        redeploy.
      </p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <StatusPill ok={env.mailerConfigured} label={`Resend key present`} />
        <StatusPill ok={env.stripeEnabled} label="Stripe key present" />
        <StatusPill ok={env.stripeWebhookConfigured} label="Stripe webhook secret set" />
        <StatusPill ok={env.sentryConfigured} label="Sentry DSN set" />
      </div>
      <dl className="mt-4 space-y-1 border-t border-[var(--color-border)] pt-4 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-[var(--color-muted)]">Mode</dt>
          <dd>{env.nodeEnv}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-[var(--color-muted)]">Web origin</dt>
          <dd>{env.webOrigin}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-[var(--color-muted)]">Alert sender</dt>
          <dd>{env.alertEmailFrom}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-[var(--color-muted)]">Stripe mode</dt>
          <dd>
            {!env.stripeEnabled ? (
              "—"
            ) : env.stripeLiveMode ? (
              <Badge className="bg-rose-500/15 text-rose-300 ring-rose-500/30">
                LIVE
              </Badge>
            ) : (
              <Badge className="bg-sky-500/15 text-sky-300 ring-sky-500/30">test</Badge>
            )}
          </dd>
        </div>
      </dl>
    </Card>
  );
}

// ── Stripe price mapping ─────────────────────────────────────────────────────

function PriceConfigCard({ canEdit }: { canEdit: boolean }) {
  const { data, isLoading, refetch, isFetching } = usePriceConfig();
  const resyncAll = useResyncAllBilling();

  return (
    <Card className="p-5">
      <div className="mb-1 flex items-center justify-between">
        <h2 className="font-semibold">Plan ↔ Stripe price mapping</h2>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw size={16} className={isFetching ? "animate-spin" : ""} />
            Re-check
          </Button>
          {canEdit && (
            <Button
              variant="secondary"
              onClick={() => resyncAll.mutate()}
              disabled={resyncAll.isPending}
            >
              Resync all subscriptions
            </Button>
          )}
        </div>
      </div>
      <p className="mb-4 text-sm text-[var(--color-muted)]">
        Prices are created in the Stripe Dashboard and validated against Stripe here.
      </p>

      {isLoading ? (
        <Spinner className="text-sky-400" />
      ) : !data?.stripeEnabled ? (
        <p className="text-sm text-[var(--color-muted)]">Stripe is not configured.</p>
      ) : data.prices.length === 0 ? (
        <p className="text-sm text-[var(--color-muted)]">
          No price IDs are configured.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--color-border)] text-left text-xs uppercase tracking-wide text-[var(--color-muted)]">
                <th className="py-2 font-medium">Plan</th>
                <th className="py-2 font-medium">Interval</th>
                <th className="py-2 font-medium">Price ID</th>
                <th className="py-2 text-right font-medium">Amount</th>
                <th className="py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {data.prices.map((p) => (
                <tr key={p.priceId} className="border-b border-[var(--color-border)] last:border-0">
                  <td className="py-2">
                    {p.interval === "one_time" ? "Setup fee" : PLAN_LABELS[p.plan]}
                  </td>
                  <td className="py-2 text-[var(--color-muted)]">{p.interval}</td>
                  <td className="py-2">
                    <code className="text-xs">{p.priceId}</code>
                  </td>
                  <td className="py-2 text-right tabular-nums">
                    {p.unitAmountCents != null ? euros(p.unitAmountCents) : "—"}
                  </td>
                  <td className="py-2">
                    {p.ok ? (
                      <span className="text-emerald-400">OK</span>
                    ) : (
                      <span className="text-rose-400" title={p.error}>
                        {p.error ? "invalid" : "inactive"}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

// ── Stripe webhook health ────────────────────────────────────────────────────

function StripeEventsCard() {
  const { data } = useStripeEvents();
  if (!data) return null;
  const failed = data.failed;

  return (
    <Card className="p-5">
      <h2 className="mb-1 font-semibold">Stripe webhook events</h2>
      {failed.length > 0 && (
        <div className="mb-3 rounded-lg border border-rose-500/30 bg-rose-500/5 p-3 text-sm">
          <p className="font-medium text-rose-300">
            {failed.length} event(s) failed to process
          </p>
          <ul className="mt-1 space-y-0.5 text-xs text-[var(--color-muted)]">
            {failed.map((e) => (
              <li key={e.id}>
                {e.type} — {e.error}
              </li>
            ))}
          </ul>
        </div>
      )}
      {data.recent.length === 0 ? (
        <p className="text-sm text-[var(--color-muted)]">No events received yet.</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {data.recent.map((e) => (
            <li key={e.id} className="flex items-center gap-3">
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  e.error ? "bg-rose-500" : e.processedAt ? "bg-emerald-500" : "bg-amber-500",
                )}
              />
              <span className="flex-1">{e.type}</span>
              <span className="text-xs text-[var(--color-muted)]">
                {relative(e.receivedAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ── Operator users ───────────────────────────────────────────────────────────

function UsersCard({ currentUserId }: { currentUserId: string }) {
  const { data: users, isLoading } = useUsers(true);
  const create = useCreateUser();
  const update = useUpdateUser();
  const [form, setForm] = useState({ email: "", name: "", role: Role.STAFF as RoleT });
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setTempPassword(null);
    try {
      const res = await create.mutateAsync(form);
      setTempPassword(res.temporaryPassword);
      setForm({ email: "", name: "", role: Role.STAFF });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create the operator");
    }
  }

  async function copyPassword() {
    if (!tempPassword) return;
    await navigator.clipboard.writeText(tempPassword);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Card className="p-5">
      <h2 className="mb-1 font-semibold">Operators</h2>
      <p className="mb-4 text-sm text-[var(--color-muted)]">
        Invite-only — there is no public registration. Deactivating an operator ends
        their sessions immediately.
      </p>

      {isLoading ? (
        <Spinner className="text-sky-400" />
      ) : (
        <div className="mb-5 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--color-border)] text-left text-xs uppercase tracking-wide text-[var(--color-muted)]">
                <th className="py-2 font-medium">Name</th>
                <th className="py-2 font-medium">Email</th>
                <th className="py-2 font-medium">Role</th>
                <th className="py-2 font-medium">Status</th>
                <th className="py-2 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users?.map((u) => (
                <tr key={u.id} className="border-b border-[var(--color-border)] last:border-0">
                  <td className="py-2">{u.name}</td>
                  <td className="py-2 text-[var(--color-muted)]">{u.email}</td>
                  <td className="py-2">
                    <Select
                      value={u.role}
                      disabled={update.isPending}
                      onChange={(e) =>
                        update.mutate({ id: u.id, role: e.target.value as RoleT })
                      }
                      className="w-28 py-1"
                    >
                      <option value="OWNER">OWNER</option>
                      <option value="STAFF">STAFF</option>
                    </Select>
                  </td>
                  <td className="py-2">
                    {u.banned ? (
                      <Badge className="bg-slate-500/15 text-slate-300 ring-slate-500/30">
                        deactivated
                      </Badge>
                    ) : (
                      <Badge className="bg-emerald-500/15 text-emerald-300 ring-emerald-500/30">
                        active
                      </Badge>
                    )}
                  </td>
                  <td className="py-2 text-right">
                    {u.id !== currentUserId && (
                      <Button
                        variant="secondary"
                        onClick={() => update.mutate({ id: u.id, banned: !u.banned })}
                        disabled={update.isPending}
                      >
                        {u.banned ? "Reactivate" : "Deactivate"}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <form
        onSubmit={invite}
        className="grid grid-cols-1 gap-3 border-t border-[var(--color-border)] pt-4 sm:grid-cols-4"
      >
        <Field label="Name" htmlFor="u-name">
          <Input
            id="u-name"
            required
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          />
        </Field>
        <Field label="Email" htmlFor="u-email">
          <Input
            id="u-email"
            type="email"
            required
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
          />
        </Field>
        <Field label="Role" htmlFor="u-role">
          <Select
            id="u-role"
            value={form.role}
            onChange={(e) => setForm((f) => ({ ...f, role: e.target.value as RoleT }))}
          >
            <option value="STAFF">STAFF</option>
            <option value="OWNER">OWNER</option>
          </Select>
        </Field>
        <div className="flex items-end">
          <Button type="submit" disabled={create.isPending} className="w-full">
            <UserPlus size={16} />
            {create.isPending ? "Creating…" : "Add operator"}
          </Button>
        </div>
      </form>

      {error && <p className="mt-3 text-sm text-rose-400">{error}</p>}

      {tempPassword && (
        <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
          <p className="text-sm font-medium">Temporary password — shown once</p>
          <p className="mt-1 text-xs text-[var(--color-muted)]">
            Send this to the operator over a secure channel. They should change it
            after signing in.
          </p>
          <div className="mt-2 flex items-center gap-2">
            <code className="flex-1 rounded bg-[var(--color-surface-2)] px-2 py-1 text-sm">
              {tempPassword}
            </code>
            <Button variant="secondary" onClick={copyPassword}>
              {copied ? <Check size={16} /> : <Copy size={16} />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
