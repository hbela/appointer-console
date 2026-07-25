import { createFileRoute, Link } from "@tanstack/react-router";
import { RefreshCw, AlertTriangle, Clock, XCircle, ExternalLink } from "lucide-react";
import { PLAN_LABELS } from "@appointer/shared";
import {
  useBillingSummary,
  useSubscriptions,
  useResyncAllBilling,
  type SubscriptionRow,
} from "../../lib/billing.js";
import { Card, Badge, Button, Spinner, PageHeader } from "../../components/ui.js";
import { SUBSCRIPTION_TINT, euros, shortDate, relative } from "../../lib/format.js";

export const Route = createFileRoute("/_authed/billing")({
  component: BillingPage,
});

function BillingPage() {
  const { user } = Route.useRouteContext();
  const { data: summary, isLoading } = useBillingSummary();
  const { data: subscriptions } = useSubscriptions();
  const resyncAll = useResyncAllBilling();

  if (isLoading || !summary) {
    return (
      <div className="flex justify-center py-16">
        <Spinner className="text-sky-400" />
      </div>
    );
  }

  const { totals, exceptions } = summary;
  const hasExceptions =
    exceptions.pastDue.length + exceptions.trialEnding.length + exceptions.cancelling.length >
    0;

  return (
    <div>
      <PageHeader
        title="Billing"
        subtitle="Subscription state mirrored from Stripe."
        actions={
          user.role === "OWNER" && (
            <Button
              variant="secondary"
              onClick={() => resyncAll.mutate()}
              disabled={resyncAll.isPending}
            >
              <RefreshCw size={16} className={resyncAll.isPending ? "animate-spin" : ""} />
              Resync all
            </Button>
          )
        }
      />

      {/* ── Headline totals ─────────────────────────────────────────────────── */}
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-sm text-[var(--color-muted)]">MRR</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums">
            {euros(totals.mrrCents)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-sm text-[var(--color-muted)]">ARR</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums">
            {euros(totals.arrCents)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-sm text-[var(--color-muted)]">Active</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums">{totals.activeCount}</p>
        </Card>
        <Card className="p-4">
          <p className="text-sm text-[var(--color-muted)]">Trialing</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums">
            {totals.trialingCount}
          </p>
        </Card>
      </div>

      {/* ── Exception lists — the actual point of this page ─────────────────── */}
      <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <ExceptionList
          title="Past due"
          icon={<AlertTriangle size={16} className="text-rose-400" />}
          rows={exceptions.pastDue}
          emptyText="No failed payments."
          detail={(s) => `${euros(s.mrrCents)}/mo · ${s.status}`}
        />
        <ExceptionList
          title="Trial ending ≤7 days"
          icon={<Clock size={16} className="text-amber-400" />}
          rows={exceptions.trialEnding}
          emptyText="No trials ending soon."
          detail={(s) => `ends ${relative(s.trialEndsAt)}`}
        />
        <ExceptionList
          title="Cancelling at period end"
          icon={<XCircle size={16} className="text-orange-400" />}
          rows={exceptions.cancelling}
          emptyText="Nobody is cancelling."
          detail={(s) => `until ${shortDate(s.currentPeriodEnd)}`}
        />
      </div>

      {!hasExceptions && (
        <Card className="mb-6 p-4 text-sm text-[var(--color-muted)]">
          Nothing needs attention this week.
        </Card>
      )}

      {/* ── All subscriptions ───────────────────────────────────────────────── */}
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--color-muted)]">
        Subscriptions
      </h2>
      <Card>
        {!subscriptions || subscriptions.length === 0 ? (
          <p className="p-6 text-center text-sm text-[var(--color-muted)]">
            No subscriptions yet. Send a clinic a checkout link from its Subscription
            tab.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--color-border)] text-left text-xs uppercase tracking-wide text-[var(--color-muted)]">
                  <th className="px-4 py-3 font-medium">Clinic</th>
                  <th className="px-4 py-3 font-medium">Plan</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">MRR</th>
                  <th className="px-4 py-3 font-medium">Period end</th>
                  <th className="px-4 py-3 font-medium">Cancelling</th>
                </tr>
              </thead>
              <tbody>
                {subscriptions.map((s) => (
                  <tr
                    key={s.id}
                    className="border-b border-[var(--color-border)] last:border-0 hover:bg-[var(--color-surface-2)]"
                  >
                    <td className="px-4 py-3">
                      <Link
                        to="/clinics/$clinicId"
                        params={{ clinicId: s.clinicId }}
                        className="font-medium hover:underline"
                      >
                        {s.clinic?.displayName ?? s.clinicId}
                      </Link>
                    </td>
                    <td className="px-4 py-3">{PLAN_LABELS[s.plan]}</td>
                    <td className="px-4 py-3">
                      <Badge className={SUBSCRIPTION_TINT[s.status]}>{s.status}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {euros(s.mrrCents)}
                    </td>
                    <td className="px-4 py-3 text-[var(--color-muted)]">
                      {shortDate(s.currentPeriodEnd)}
                    </td>
                    <td className="px-4 py-3">
                      {s.cancelAtPeriodEnd ? (
                        <span className="text-orange-400">yes</span>
                      ) : (
                        <span className="text-[var(--color-muted)]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* ── Recent invoices ─────────────────────────────────────────────────── */}
      {summary.recentInvoices.length > 0 && (
        <>
          <h2 className="mb-2 mt-6 text-sm font-semibold uppercase tracking-wide text-[var(--color-muted)]">
            Recent invoices
          </h2>
          <Card>
            <ul className="divide-y divide-[var(--color-border)]">
              {summary.recentInvoices.map((inv) => (
                <li key={inv.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
                  <span className="min-w-40 font-medium">
                    {inv.clinic?.displayName ?? inv.clinicId}
                  </span>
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
                    {shortDate(inv.createdAt)}
                  </span>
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
          </Card>
        </>
      )}
    </div>
  );
}

function ExceptionList({
  title,
  icon,
  rows,
  emptyText,
  detail,
}: {
  title: string;
  icon: React.ReactNode;
  rows: SubscriptionRow[];
  emptyText: string;
  detail: (s: SubscriptionRow) => string;
}) {
  return (
    <Card className="p-4">
      <h3 className="mb-2 flex items-center gap-2 font-semibold">
        {icon}
        {title}
        <span className="ml-auto text-sm tabular-nums text-[var(--color-muted)]">
          {rows.length}
        </span>
      </h3>
      {rows.length === 0 ? (
        <p className="text-sm text-[var(--color-muted)]">{emptyText}</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((s) => (
            <li key={s.id} className="text-sm">
              <Link
                to="/clinics/$clinicId"
                params={{ clinicId: s.clinicId }}
                className="font-medium hover:underline"
              >
                {s.clinic?.displayName ?? s.clinicId}
              </Link>
              <span className="ml-2 text-[var(--color-muted)]">{detail(s)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
