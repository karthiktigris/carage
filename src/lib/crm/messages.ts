// Follow-up wording and links. Messages leave from the advisor's own phone
// (WhatsApp click-to-chat, a call, or email), so nothing here sends anything:
// it only builds the prefilled text and the link that opens it.
import { formatDate, formatPlate } from "../format";

export const TASK_KINDS = ["service_due", "post_service", "lapsed", "insurance_renewal", "puc_renewal", "manual"] as const;
export type TaskKind = (typeof TASK_KINDS)[number];

export const TASK_KIND_LABELS: Record<TaskKind, string> = {
  service_due: "Service due",
  post_service: "After-service call",
  lapsed: "Win back",
  insurance_renewal: "Insurance renewal",
  puc_renewal: "PUC renewal",
  manual: "Follow-up",
};

export const OUTCOMES = ["reached", "booked", "no_answer", "not_interested", "opted_out", "wrong_number", "sold"] as const;
export type Outcome = (typeof OUTCOMES)[number];

export const OUTCOME_LABELS: Record<Outcome, string> = {
  reached: "Spoke to them",
  booked: "Booked a visit",
  no_answer: "No answer",
  not_interested: "Not interested",
  opted_out: "Stop reminders",
  wrong_number: "Wrong number",
  sold: "Car sold",
};

export const CHANNELS = ["call", "whatsapp", "email", "visit", "note"] as const;
export type Channel = (typeof CHANNELS)[number];

export const CHANNEL_LABELS: Record<Channel, string> = {
  call: "Call",
  whatsapp: "WhatsApp",
  email: "Email",
  visit: "Visit",
  note: "Note",
};

export function isTaskKind(v: unknown): v is TaskKind {
  return typeof v === "string" && (TASK_KINDS as readonly string[]).includes(v);
}
export function isOutcome(v: unknown): v is Outcome {
  return typeof v === "string" && (OUTCOMES as readonly string[]).includes(v);
}
export function isChannel(v: unknown): v is Channel {
  return typeof v === "string" && (CHANNELS as readonly string[]).includes(v);
}

export type MessageContext = {
  kind: TaskKind;
  customerName: string | null;
  outletName: string;
  registrationNo?: string | null;
  vehicleName?: string | null;
  /** Service due date, or the insurance or PUC expiry, as YYYY-MM-DD. */
  date?: string | null;
  /** Today as YYYY-MM-DD, to word a date that has already passed. */
  today?: string;
};

/** "Ravi Kumar" -> "Ravi"; all-caps imports ("DINESH") read as "Dinesh". */
export function firstName(name: string | null | undefined): string | null {
  const word = name?.trim().split(/\s+/)[0]?.replace(/[^\p{L}'-]/gu, "");
  // Initials ("K. Suresh") don't make a greeting.
  if (!word || word.length < 2) return null;
  return word === word.toUpperCase() ? word[0] + word.slice(1).toLowerCase() : word;
}

function carLabel(c: MessageContext): string {
  const plate = c.registrationNo ? formatPlate(c.registrationNo) : null;
  if (c.vehicleName && plate) return `${c.vehicleName} (${plate})`;
  return c.vehicleName || plate || "car";
}

/** The prefilled message for a follow-up. Plain, short, no promises on price. */
export function followUpMessage(c: MessageContext): string {
  const hi = firstName(c.customerName) ? `Hi ${firstName(c.customerName)}` : "Hello";
  const car = carLabel(c);
  const when = c.date ? formatDate(c.date) : null;
  const from = `${hi}, this is ${c.outletName}.`;
  switch (c.kind) {
    case "service_due":
      if (when && c.today && c.date! < c.today) {
        return `${from} Your ${car} was due for its periodic service on ${when}. Reply here with a day that suits you and we'll keep a slot ready.`;
      }
      return `${from} Your ${car} is due for its periodic service${when ? ` around ${when}` : ""}. Reply here with a day that suits you and we'll keep a slot ready.`;
    case "post_service":
      return `${from} Thank you for bringing your ${car} in. Is everything running well since the service? If anything doesn't feel right, reply here and we'll look at it.`;
    case "lapsed":
      return `${from} It's been a while since we saw your ${car}. If it's due for a service or anything needs a look, reply here and we'll book you in.`;
    case "insurance_renewal":
      return `${from} The insurance on your ${car} ${when ? `expires on ${when}` : "is due for renewal"}. Reply here if you'd like help with the renewal.`;
    case "puc_renewal":
      return `${from} The PUC certificate for your ${car} ${when ? `expires on ${when}` : "is due for renewal"}. We can do the emission test when you next drop by. Reply here to fix a time.`;
    case "manual":
      return `${from} `;
  }
}

/** wa.me click-to-chat link for a 10-digit Indian mobile, or null. */
export function whatsappLink(phone: string | null | undefined, text: string): string | null {
  if (!phone || !/^[6-9]\d{9}$/.test(phone)) return null;
  return `https://wa.me/91${phone}?text=${encodeURIComponent(text)}`;
}

export function mailtoLink(email: string | null | undefined, subject: string, body: string): string | null {
  if (!email || !email.includes("@")) return null;
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function telLink(phone: string | null | undefined): string | null {
  if (!phone || !/^\d{10}$/.test(phone)) return null;
  return `tel:+91${phone}`;
}

/**
 * Whether the front desk may send this customer a reminder message.
 * Calls are always allowed; a WhatsApp or email reminder needs the customer's
 * yes to reminders (logged consent, or the WhatsApp opt-in at check-in), and
 * a logged "no" always wins.
 */
export function canMessage(consent: boolean | null | undefined, whatsappOptIn: boolean, kind: TaskKind): boolean {
  // A post-service check is a service update on their own job, not a reminder.
  if (consent === false && kind !== "post_service") return false;
  return consent === true || whatsappOptIn;
}

// ---------------------------------------------------------------------------
// Lapsed customers
// ---------------------------------------------------------------------------

export const LAPSED_BUCKETS = ["6-12", "12-18", "18+"] as const;
export type LapsedBucket = (typeof LAPSED_BUCKETS)[number];

export const LAPSED_LABELS: Record<LapsedBucket, string> = {
  "6-12": "6 to 12 months",
  "12-18": "12 to 18 months",
  "18+": "Over 18 months",
};

export function isLapsedBucket(v: unknown): v is LapsedBucket {
  return typeof v === "string" && (LAPSED_BUCKETS as readonly string[]).includes(v);
}

/** Last-visit date range (YYYY-MM-DD, inclusive start, exclusive end) for a bucket. */
export function lapsedRange(bucket: LapsedBucket, today: string): { from: string | null; before: string } {
  const monthsAgo = (m: number) => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - m);
    return d.toISOString().slice(0, 10);
  };
  if (bucket === "6-12") return { from: monthsAgo(12), before: monthsAgo(6) };
  if (bucket === "12-18") return { from: monthsAgo(18), before: monthsAgo(12) };
  return { from: null, before: monthsAgo(18) };
}

/** "3 months ago", "1 year 4 months ago". */
export function sinceLabel(date: string | null | undefined, today: string): string {
  if (!date) return "";
  const a = new Date(`${date}T00:00:00Z`);
  const b = new Date(`${today}T00:00:00Z`);
  let months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
  if (b.getUTCDate() < a.getUTCDate()) months -= 1;
  if (months < 1) {
    const days = Math.round((b.getTime() - a.getTime()) / 86_400_000);
    return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
  }
  const y = Math.floor(months / 12);
  const m = months % 12;
  const parts = [y ? `${y} ${y === 1 ? "year" : "years"}` : "", m ? `${m} ${m === 1 ? "month" : "months"}` : ""].filter(Boolean);
  return `${parts.join(" ")} ago`;
}

/** "Due in 5 days", "Due today", "Overdue by 12 days". */
export function dueLabel(days: number): string {
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  if (days > 1) return `Due in ${days} days`;
  return days === -1 ? "Overdue by 1 day" : `Overdue by ${-days} days`;
}
