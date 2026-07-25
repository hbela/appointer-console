/**
 * The onboarding checklist template — a 1:1 mirror of the companion repo's
 * `docs/onboarding-new-clinic.md` phases 0–6 (PRD §5.6, §9). Seeded per clinic on
 * creation. Item labels match the runbook wording so the two never drift.
 *
 * Two items are flagged `blocksGoLive` and shown in red until done, because both
 * are recoverable-only-before-launch mistakes.
 */

export interface ChecklistTemplateItem {
  key: string;
  phase: number;
  phaseLabel: string;
  label: string;
  order: number;
  blocksGoLive: boolean;
}

interface PhaseSpec {
  phase: number;
  phaseLabel: string;
  items: Array<{ key: string; label: string; blocksGoLive?: boolean }>;
}

const PHASES: PhaseSpec[] = [
  {
    phase: 0,
    phaseLabel: "Contract",
    items: [
      { key: "agreement_signed", label: "Agreement signed" },
      { key: "dpa_signed", label: "DPA signed" },
      { key: "intake_complete", label: "Intake form complete" },
      { key: "intake_saved", label: "Intake saved as docs/clinics/<id>.md" },
    ],
  },
  {
    phase: 1,
    phaseLabel: "Config",
    items: [
      { key: "clinic_config_written", label: "packages/shared/src/clinics/<id>.ts written" },
      { key: "registered_in_clinic_ts", label: "Registered in clinic.ts" },
      { key: "branding_assets", label: "Branding assets" },
      { key: "check_types_faq", label: "pnpm check-types + local FAQ check" },
      { key: "merged_to_main", label: "Merged to main" },
    ],
  },
  {
    phase: 2,
    phaseLabel: "Stack",
    items: [
      { key: "dns_a_record", label: "DNS A record" },
      { key: "coolify_resource", label: "Coolify resource + domain + SSL" },
      { key: "env_vars_set", label: "Env vars set (incl. VITE_CLINIC_ID as build var)" },
      { key: "key_ceremony_escrow", label: "Key ceremony + escrow tested" },
      { key: "deployed", label: "Deployed" },
      { key: "seeded_minimal", label: "Seeded --minimal" },
      { key: "unlocked_passwords_changed", label: "Unlocked, seeded passwords changed" },
      { key: "nightly_backup", label: "Nightly backup scheduled" },
      { key: "restore_drill_passed", label: "Restore drill passed", blocksGoLive: true },
    ],
  },
  {
    phase: 3,
    phaseLabel: "n8n",
    items: [
      { key: "workflows_imported", label: "3 workflows imported on clinic-scoped paths" },
      { key: "http_nodes_repointed", label: "HTTP nodes repointed + API key" },
      { key: "faq_node", label: "FAQ node → /api/faq" },
      { key: "gmail_credential", label: "Gmail credential + manager recipient" },
      { key: "activated_smoke_tested", label: "Activated & smoke-tested" },
    ],
  },
  {
    phase: 4,
    phaseLabel: "Retell",
    items: [
      { key: "agent_cloned", label: "Agent cloned (pnpm retell:clone)" },
      { key: "prompt_reviewed", label: "Prompt reviewed line by line" },
      { key: "voice_set", label: "Voice set" },
      { key: "agent_published", label: "Agent published" },
      { key: "test_number_validated", label: "Test number validated" },
      { key: "ids_recorded", label: "agent_id/llm_id recorded" },
      { key: "real_number_live", label: "Real +36 number live" },
    ],
  },
  {
    phase: 5,
    phaseLabel: "Monitoring",
    items: [
      { key: "uptimerobot", label: "UptimeRobot (health + bare domain)" },
      { key: "sentry_projects", label: "Sentry projects" },
      { key: "healthchecks_io", label: "healthchecks.io" },
      { key: "monitoring_runbook", label: "Added to monitoring-runbook.md" },
      { key: "added_to_console", label: "Added to this console" },
    ],
  },
  {
    phase: 6,
    phaseLabel: "Go-live",
    items: [
      { key: "health_green_unlocked", label: "Health green & unlocked" },
      { key: "faq_correct", label: "FAQ returns this clinic's facts" },
      { key: "branding_correct", label: "Branding correct in all languages" },
      { key: "chat_booking_email", label: "Chat booking + email" },
      { key: "voice_booking_email", label: "Voice booking + post-call email" },
      { key: "cross_tenant_check", label: "Cross-tenant check clean", blocksGoLive: true },
      { key: "subscription_active", label: "Subscription active in Stripe" },
    ],
  },
];

export const CHECKLIST_TEMPLATE: ChecklistTemplateItem[] = PHASES.flatMap((p) =>
  p.items.map((item, i) => ({
    key: item.key,
    phase: p.phase,
    phaseLabel: p.phaseLabel,
    label: item.label,
    order: p.phase * 100 + i,
    blocksGoLive: item.blocksGoLive ?? false,
  })),
);

export const CHECKLIST_PHASES = PHASES.map(({ phase, phaseLabel }) => ({
  phase,
  phaseLabel,
}));
