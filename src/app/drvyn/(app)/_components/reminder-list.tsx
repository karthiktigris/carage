import { Icon, type IconName } from "@/components/icons";
import { formatDate } from "@/lib/format";
import { dueLabel, type Reminder, type ReminderKind, type Urgency } from "@/lib/drvyn/reminders";
import { daysUntil } from "@/lib/format";

const ICON: Record<ReminderKind, IconName> = {
  service: "wrench",
  plan: "wrench",
  insurance: "shield",
  puc: "leaf",
  battery: "battery",
};

const TAG: Record<Urgency, { label: string; className: string }> = {
  overdue: { label: "Overdue", className: "bg-red-100 text-red-800" },
  due: { label: "Due", className: "bg-amber-100 text-amber-900" },
  soon: { label: "Soon", className: "bg-slate-200 text-slate-700" },
  later: { label: "Later", className: "bg-slate-100 text-slate-600" },
};

/** Urgency as a chip with a word, so it never depends on colour alone. */
export function UrgencyChip({ urgency }: { urgency: Urgency }) {
  const t = TAG[urgency];
  return <span className={`chip shrink-0 ${t.className}`}>{t.label}</span>;
}

export function ReminderList({ items, empty }: { items: Reminder[]; empty?: string }) {
  if (!items.length) return <p className="px-4 pb-4 text-sm text-muted">{empty ?? "Nothing due. We'll tell you when something is."}</p>;
  return (
    <ul>
      {items.map((r) => {
        const when = r.date ? `${r.detail} ${formatDate(r.date)} (${dueLabel(daysUntil(r.date))})` : r.detail;
        return (
          <li key={`${r.kind}-${r.title}`} className="flex items-center gap-3 border-t border-line px-4 py-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-primary-soft text-primary">
              <Icon name={ICON[r.kind]} size={20} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{r.title}</span>
              <span className="block text-sm text-muted">{when}</span>
            </span>
            <UrgencyChip urgency={r.urgency} />
          </li>
        );
      })}
    </ul>
  );
}
