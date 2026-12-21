// "Coming up" items for a car: dates from the owner's own entries and the
// workshop's records, sorted with the most urgent first.
import { daysUntil, formatKm } from "../format";
import type { PlanItem } from "./plan";

export type Urgency = "overdue" | "due" | "soon" | "later";
export type ReminderKind = "service" | "insurance" | "puc" | "battery" | "plan";

export type Reminder = {
  kind: ReminderKind;
  title: string;
  detail: string;
  date: string | null;
  urgency: Urgency;
  /** Lower comes first. */
  rank: number;
};

/** Due within 30 days counts as "due"; within 90 as "soon". */
export function urgencyFor(days: number): Urgency {
  if (days < 0) return "overdue";
  if (days <= 30) return "due";
  if (days <= 90) return "soon";
  return "later";
}

export function dueLabel(days: number): string {
  if (days < -1) return `${-days} days overdue`;
  if (days === -1) return "1 day overdue";
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return `${days} days`;
}

type DateInputs = {
  nextServiceDueOn: string | null;
  insuranceExpiryOn: string | null;
  pucExpiryOn: string | null;
  batteryFittedOn: string | null;
};

const BATTERY_CHECK_AFTER_MONTHS = 36;

function addMonths(date: string, months: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

/** Date-based reminders; the service plan (km-based) adds its own items. */
export function dateReminders(input: DateInputs, now = new Date()): Reminder[] {
  const out: Reminder[] = [];
  const push = (kind: ReminderKind, title: string, date: string | null, detail: (d: number) => string) => {
    if (!date) return;
    const days = daysUntil(date, now);
    out.push({ kind, title, detail: detail(days), date, urgency: urgencyFor(days), rank: days });
  };
  push("service", "Service due", input.nextServiceDueOn, (d) => (d < 0 ? "Was due" : "Due") + " by the date your workshop set");
  push("insurance", "Insurance renewal", input.insuranceExpiryOn, (d) => (d < 0 ? "Expired" : "Expires"));
  push("puc", "PUC certificate", input.pucExpiryOn, (d) => (d < 0 ? "Expired" : "Expires"));
  if (input.batteryFittedOn) {
    push("battery", "Battery check", addMonths(input.batteryFittedOn, BATTERY_CHECK_AFTER_MONTHS), () => "Batteries usually need a load test after 3 years");
  }
  return out.sort((a, b) => a.rank - b.rank);
}

/** Service plan items worth showing in "Coming up": anything not "later". */
export function planReminders(plan: PlanItem[]): Reminder[] {
  return plan
    .filter((p) => p.urgency !== "later")
    .map((p) => {
      const byKm = p.kmLeft != null && (p.daysLeft == null || p.kmLeft / 35 < p.daysLeft);
      // With no record, the due date is only counted from the car's age, so a
      // "1,200 days overdue" figure would claim more than we know.
      const unknown = !byKm && !p.lastDoneOn && (p.daysLeft ?? 0) < 0;
      const detail = byKm
        ? p.kmLeft! < 0
          ? `Was due at ${formatKm(p.dueKm)}`
          : `Due at ${formatKm(p.dueKm)}, in ${formatKm(p.kmLeft)}`
        : unknown
          ? "No record of this yet. Worth a check at your next service"
          : p.lastDoneOn
            ? "Due"
            : "No record of this yet. Due";
      return {
        kind: p.key === "battery" ? ("battery" as const) : ("plan" as const),
        title: p.title,
        detail,
        date: byKm || unknown ? null : p.dueOn,
        urgency: p.urgency,
        // ~35 km a day is a typical city car; puts km-based items among dated ones.
        rank: byKm ? Math.round(p.kmLeft! / 35) : unknown ? 0 : (p.daysLeft ?? 0),
      };
    });
}
