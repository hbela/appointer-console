import { useMemo } from "react";
import { Check, AlertTriangle } from "lucide-react";
import { useUpdateChecklistItem } from "../lib/clinics.js";
import type { ChecklistItem } from "../lib/types.js";
import { cn } from "./ui.js";

/** The onboarding checklist, grouped by phase with per-phase progress (PRD §6.4). */
export function ChecklistPanel({
  clinicId,
  items,
}: {
  clinicId: string;
  items: ChecklistItem[];
}) {
  const update = useUpdateChecklistItem(clinicId);

  const phases = useMemo(() => {
    const byPhase = new Map<number, ChecklistItem[]>();
    for (const item of [...items].sort((a, b) => a.order - b.order)) {
      const list = byPhase.get(item.phase) ?? [];
      list.push(item);
      byPhase.set(item.phase, list);
    }
    return [...byPhase.entries()].sort((a, b) => a[0] - b[0]);
  }, [items]);

  return (
    <div className="space-y-6">
      {phases.map(([phase, phaseItems]) => {
        const done = phaseItems.filter((i) => i.done).length;
        return (
          <div key={phase}>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Phase {phase}</h3>
              <span className="text-xs text-[var(--color-muted)]">
                {done}/{phaseItems.length}
              </span>
            </div>
            <ul className="divide-y divide-[var(--color-border)] overflow-hidden rounded-lg border border-[var(--color-border)]">
              {phaseItems.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center gap-3 bg-[var(--color-surface)] px-3 py-2.5"
                >
                  <button
                    onClick={() =>
                      update.mutate({ itemId: item.id, done: !item.done })
                    }
                    disabled={update.isPending}
                    className={cn(
                      "flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors",
                      item.done
                        ? "border-emerald-500 bg-emerald-500 text-white"
                        : "border-[var(--color-border)] hover:border-sky-500",
                    )}
                    aria-label={item.done ? "Mark incomplete" : "Mark complete"}
                  >
                    {item.done && <Check size={14} />}
                  </button>
                  <span
                    className={cn(
                      "flex-1 text-sm",
                      item.done && "text-[var(--color-muted)] line-through",
                    )}
                  >
                    {item.label}
                  </span>
                  {item.blocksGoLive && !item.done && (
                    <span
                      className="inline-flex items-center gap-1 text-xs text-rose-400"
                      title="Blocks go-live"
                    >
                      <AlertTriangle size={13} /> blocks go-live
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
