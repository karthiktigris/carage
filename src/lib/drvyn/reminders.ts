// "Coming up" items for a car: dates from the owner's own entries and the
// workshop's records, sorted with the most urgent first.
import { daysUntil } from "../format";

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
