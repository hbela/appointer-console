import { useState } from "react";
import { createFileRoute, redirect, useNavigate, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import {
  CLINIC_STATUSES,
  PLANS,
  PLAN_LABELS,
  createClinicSchema,
  type ClinicStatus,
} from "@appointer/shared";
import { useCreateClinic } from "../../../lib/clinics.js";
import { ApiError } from "../../../lib/api.js";
import { Button, Card, PageHeader } from "../../../components/ui.js";
import { Field, Input, Select, Textarea } from "../../../components/form.js";
import { STATUS_LABELS } from "../../../lib/format.js";

export const Route = createFileRoute("/_authed/clinics/new")({
  beforeLoad: ({ context }) => {
    if (context.user.role !== "OWNER") throw redirect({ to: "/clinics" });
  },
  component: NewClinicPage,
});

interface FormState {
  slug: string;
  displayName: string;
  legalName: string;
  ownerName: string;
  ownerEmail: string;
  ownerPhone: string;
  country: string;
  timezone: string;
  domain: string;
  healthUrl: string;
  status: ClinicStatus;
  plan: string;
  monitoringEnabled: boolean;
  notes: string;
}

const EMPTY: FormState = {
  slug: "",
  displayName: "",
  legalName: "",
  ownerName: "",
  ownerEmail: "",
  ownerPhone: "",
  country: "",
  timezone: "",
  domain: "",
  healthUrl: "",
  status: "LEAD",
  plan: "NONE",
  monitoringEnabled: false,
  notes: "",
};

function NewClinicPage() {
  const navigate = useNavigate();
  const create = useCreateClinic();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [healthUrlEdited, setHealthUrlEdited] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function onDomainChange(value: string) {
    setForm((f) => ({
      ...f,
      domain: value,
      healthUrl: healthUrlEdited
        ? f.healthUrl
        : value.trim()
          ? `https://${value.trim()}/api/health`
          : "",
    }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});
    setServerError(null);

    const parsed = createClinicSchema.safeParse(form);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (typeof key === "string" && !fieldErrors[key]) {
          fieldErrors[key] = issue.message;
        }
      }
      setErrors(fieldErrors);
      return;
    }

    try {
      const { clinic } = await create.mutateAsync(parsed.data);
      await navigate({ to: "/clinics/$clinicId", params: { clinicId: clinic.id } });
    } catch (err) {
      setServerError(
        err instanceof ApiError ? err.message : "Failed to create clinic",
      );
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Link
        to="/clinics"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-[var(--color-muted)] hover:text-[var(--color-text)]"
      >
        <ArrowLeft size={16} /> Back to clinics
      </Link>
      <PageHeader title="New clinic" subtitle="Record a clinic — lead through go-live." />

      <form onSubmit={onSubmit}>
        <Card className="space-y-5 p-6">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Field
              label="Slug"
              htmlFor="slug"
              hint="Must equal the tenant stack's CLINIC_ID (lowercase-kebab)."
              error={errors.slug}
            >
              <Input
                id="slug"
                value={form.slug}
                onChange={(e) => set("slug", e.target.value)}
                placeholder="corona"
              />
            </Field>
            <Field label="Display name" htmlFor="displayName" error={errors.displayName}>
              <Input
                id="displayName"
                value={form.displayName}
                onChange={(e) => set("displayName", e.target.value)}
                placeholder="Corona Dental"
              />
            </Field>
            <Field label="Legal name" htmlFor="legalName">
              <Input
                id="legalName"
                value={form.legalName}
                onChange={(e) => set("legalName", e.target.value)}
              />
            </Field>
            <Field label="Domain" htmlFor="domain">
              <Input
                id="domain"
                value={form.domain}
                onChange={(e) => onDomainChange(e.target.value)}
                placeholder="corona.appointer.hu"
              />
            </Field>
            <Field
              label="Health URL"
              htmlFor="healthUrl"
              hint="Auto-filled from domain; edit if it differs."
              error={errors.healthUrl}
            >
              <Input
                id="healthUrl"
                value={form.healthUrl}
                onChange={(e) => {
                  setHealthUrlEdited(true);
                  set("healthUrl", e.target.value);
                }}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Country" htmlFor="country">
                <Input
                  id="country"
                  value={form.country}
                  onChange={(e) => set("country", e.target.value)}
                  placeholder="HU"
                />
              </Field>
              <Field label="Timezone" htmlFor="timezone">
                <Input
                  id="timezone"
                  value={form.timezone}
                  onChange={(e) => set("timezone", e.target.value)}
                  placeholder="Europe/Budapest"
                />
              </Field>
            </div>
          </div>

          <div className="border-t border-[var(--color-border)] pt-5">
            <h3 className="mb-3 text-sm font-medium text-[var(--color-muted)]">
              Business contact
            </h3>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
              <Field label="Owner name" htmlFor="ownerName">
                <Input
                  id="ownerName"
                  value={form.ownerName}
                  onChange={(e) => set("ownerName", e.target.value)}
                />
              </Field>
              <Field label="Owner email" htmlFor="ownerEmail" error={errors.ownerEmail}>
                <Input
                  id="ownerEmail"
                  type="email"
                  value={form.ownerEmail}
                  onChange={(e) => set("ownerEmail", e.target.value)}
                />
              </Field>
              <Field label="Owner phone" htmlFor="ownerPhone">
                <Input
                  id="ownerPhone"
                  value={form.ownerPhone}
                  onChange={(e) => set("ownerPhone", e.target.value)}
                />
              </Field>
            </div>
          </div>

          <div className="border-t border-[var(--color-border)] pt-5">
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
              <Field label="Lifecycle status" htmlFor="status">
                <Select
                  id="status"
                  value={form.status}
                  onChange={(e) => set("status", e.target.value as ClinicStatus)}
                >
                  {CLINIC_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABELS[s as ClinicStatus]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Plan" htmlFor="plan">
                <Select
                  id="plan"
                  value={form.plan}
                  onChange={(e) => set("plan", e.target.value)}
                >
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
                    className="h-4 w-4 rounded border-[var(--color-border)]"
                  />
                  Poll this clinic's health
                </label>
              </Field>
            </div>
          </div>

          <Field label="Notes" htmlFor="notes">
            <Textarea
              id="notes"
              value={form.notes}
              onChange={(e) => set("notes", e.target.value)}
              placeholder="Markdown free-text…"
            />
          </Field>

          {serverError && <p className="text-sm text-rose-400">{serverError}</p>}

          <div className="flex justify-end gap-2 border-t border-[var(--color-border)] pt-5">
            <Link to="/clinics">
              <Button type="button" variant="secondary">
                Cancel
              </Button>
            </Link>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? "Creating…" : "Create clinic"}
            </Button>
          </div>
        </Card>
      </form>
    </div>
  );
}
