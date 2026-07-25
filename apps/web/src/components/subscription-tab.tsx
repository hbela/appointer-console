import { useState } from "react";
import { Copy, ExternalLink, RefreshCw, Check } from "lucide-react";
import {
  PLANS,
  PLAN_LABELS,
  Plan,
  BillingInterval,
  type Plan as PlanT,
  type BillingInterval as IntervalT,
} from "@appointer/shared";
import {
  useClinicBilling,
  useCreateCheckoutLink,
  useBillingPortalLink,
  useResyncClinicBilling,
} from "../lib/billing.js";
import { ApiError } from "../lib/api.js";
import { Card, Button, Badge, Spinner } from "./ui.js";
import { Field, Select } from "./form.js";
import { SUBSCRIPTION_TINT, euros, shortDate, relative } from "../lib/format.js";

/**
 * Clinic Subscription tab (PRD §6.4). Billing actions are OWNER-only — the server
 * enforces that too; hiding them here is convenience, not security.
 */
export function SubscriptionTab({
  clinicId,
  canManage,
}: {
  clinicId: string;
  canManage: boolean;
}) {
  const { data, isLoading } = useClinicBilling(clinicId);
  const checkout = useCreateCheckoutLink(clinicId);
  const portal = useBillingPortalLink(clinicId);
  const resync = useResyncClinicBilling(clinicId);

  const [plan, setPlan] = useState<PlanT>(Plan.PROFESSIONAL);
  const [interval, setInterval] = useState<IntervalT>(BillingInterval.month);
  const [includeSetupFee, setIncludeSetupFee] = useState(false);
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (isLoading || !data) {
    return (
      <div className="flex justify-center py-16">
        <Spinner className="text-sky-400" />
      </div>
    );
  }

  const { subscription: sub, invoices, stripeEnabled } = data;

  async function createLink() {
    setError(null);
    setCheckoutUrl(null);
    setCopied(false);
    try {
      const { url } = await checkout.mutateAsync({ plan, interval, includeSetupFee });
      setCheckoutUrl(url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create checkout link");
    }
  }

  async function openPortal() {
    setError(null);
    try {
      const { url } = await portal.mutateAsync();
      window.open(url, "_blank", "noopener");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not open billing portal");
    }
  }

  async function copyUrl() {
    if (!checkoutUrl) return;
    await navigator.clipboard.writeText(checkoutUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="space-y-4">
      {!stripeEnabled && (
        <Card className="border-amber-500/30 bg-amber-500/5 p-4 text-sm">
          Stripe is not configured on the API — billing actions are disabled. Set
          <code className="mx-1 rounded bg-[var(--color-surface-2)] px-1">
            STRIPE_SECRET_KEY
          </code>
          to enable them.
        </Card>
      )}

      {/* ── Current subscription ─────────────────────────────────────────────── */}
      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-semibold">Subscription</h3>
          {canManage && sub?.stripeCustomerId && (
            <div className="flex gap-2">
              <Button variant="secondary" onClick={openPortal} disabled={portal.isPending}>
                <ExternalLink size={16} /> Billing portal
              </Button>
              <Button
                variant="secondary"
                onClick={() => resync.mutate()}
                disabled={resync.isPending}
              >
                <RefreshCw size={16} className={resync.isPending ? "animate-spin" : ""} />
                Resync
              </Button>
            </div>
          )}
        </div>

        {!sub ? (
          <p className="text-sm text-[var(--color-muted)]">
            No subscription yet. Create a checkout link below and email it to the clinic.
          </p>
        ) : (
          <dl className="divide-y divide-[var(--color-border)]">
            <Row label="Status">
              <Badge className={SUBSCRIPTION_TINT[sub.status]}>{sub.status}</Badge>
            </Row>
            <Row label="Plan">{PLAN_LABELS[sub.plan]}</Row>
            <Row label="Price">
              {sub.unitAmountCents != null
                ? `${euros(sub.unitAmountCents)} / ${sub.interval ?? "—"}`
                : "—"}
            </Row>
            <Row label="MRR">{euros(sub.mrrCents)}</Row>
            <Row label="Current period ends">{shortDate(sub.currentPeriodEnd)}</Row>
            {sub.trialEndsAt && <Row label="Trial ends">{shortDate(sub.trialEndsAt)}</Row>}
            <Row label="Cancelling at period end">
              {sub.cancelAtPeriodEnd ? (
                <span className="text-orange-400">yes</span>
              ) : (
                "no"
              )}
            </Row>
            <Row label="Last synced">{relative(sub.syncedAt)}</Row>
          </dl>
        )}
      </Card>

      {/* ── Create checkout link ─────────────────────────────────────────────── */}
      {canManage && stripeEnabled && (
        <Card className="p-5">
          <h3 className="mb-1 font-semibold">Create checkout link</h3>
          <p className="mb-4 text-sm text-[var(--color-muted)]">
            Stripe-hosted Checkout. Copy the URL and email it to the clinic — no card
            details ever reach the console.
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Plan" htmlFor="co-plan">
              <Select
                id="co-plan"
                value={plan}
                onChange={(e) => setPlan(e.target.value as PlanT)}
              >
                {PLANS.filter((p) => p !== Plan.NONE).map((p) => (
                  <option key={p} value={p}>
                    {PLAN_LABELS[p]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Billing interval" htmlFor="co-interval">
              <Select
                id="co-interval"
                value={interval}
                onChange={(e) => setInterval(e.target.value as IntervalT)}
              >
                <option value="month">Monthly</option>
                <option value="year">Annual</option>
              </Select>
            </Field>
            <Field label="Setup fee" htmlFor="co-setup">
              <label className="flex h-[38px] items-center gap-2 text-sm">
                <input
                  id="co-setup"
                  type="checkbox"
                  checked={includeSetupFee}
                  onChange={(e) => setIncludeSetupFee(e.target.checked)}
                  className="h-4 w-4"
                />
                Include one-off setup fee
              </label>
            </Field>
          </div>

          <div className="mt-4 flex items-center gap-3">
            <Button onClick={createLink} disabled={checkout.isPending}>
              {checkout.isPending ? "Creating…" : "Create checkout link"}
            </Button>
          </div>

          {checkoutUrl && (
            <div className="mt-4 flex items-center gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] p-3">
              <code className="flex-1 truncate text-xs">{checkoutUrl}</code>
              <Button variant="secondary" onClick={copyUrl}>
                {copied ? <Check size={16} /> : <Copy size={16} />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          )}
        </Card>
      )}

      {error && (
        <Card className="border-rose-500/30 bg-rose-500/5 p-4 text-sm text-rose-300">
          {error}
        </Card>
      )}

      {/* ── Invoices ─────────────────────────────────────────────────────────── */}
      <Card>
        <h3 className="border-b border-[var(--color-border)] p-4 font-semibold">
          Invoices
        </h3>
        {invoices.length === 0 ? (
          <p className="p-4 text-sm text-[var(--color-muted)]">No invoices yet.</p>
        ) : (
          <ul className="divide-y divide-[var(--color-border)]">
            {invoices.map((inv) => (
              <li key={inv.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
                <Badge
                  className={
                    inv.status === "paid"
                      ? "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30"
                      : "bg-rose-500/15 text-rose-300 ring-rose-500/30"
                  }
                >
                  {inv.status}
                </Badge>
                <span className="tabular-nums">{euros(inv.amountDueCents)}</span>
                <span className="text-[var(--color-muted)]">
                  {shortDate(inv.periodStart)} → {shortDate(inv.periodEnd)}
                </span>
                {inv.attemptCount > 1 && (
                  <span className="text-xs text-amber-400">
                    {inv.attemptCount} attempts
                  </span>
                )}
                {inv.hostedInvoiceUrl && (
                  <a
                    href={inv.hostedInvoiceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="ml-auto inline-flex items-center gap-1 text-sky-400 hover:underline"
                  >
                    view <ExternalLink size={13} />
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <dt className="text-sm text-[var(--color-muted)]">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}
