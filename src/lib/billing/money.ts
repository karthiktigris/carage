// The money part of the home page: billed and collected today, what is still
// owed and how old it is, and this month against last month. Pure functions
// over Carage invoices and payments (imported OKMechanic bills stay out).

export type MoneyInvoice = { invoiceDate: string; total: number; due: number };
export type MoneyPayment = { paidOn: string; amount: number; method: string };

export const PAYMENT_METHODS = ["cash", "upi", "card", "bank_transfer", "cheque", "insurer", "other"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: "Cash",
  upi: "UPI",
  card: "Card",
  bank_transfer: "Bank transfer",
  cheque: "Cheque",
  insurer: "Insurer",
  legacy_import: "OKMechanic",
  other: "Other",
};

export type DueBucket = "0_7" | "8_30" | "over_30";
export const DUE_BUCKET_LABELS: Record<DueBucket, string> = { "0_7": "0 to 7 days", "8_30": "8 to 30 days", over_30: "Over 30 days" };

export type MoneySummary = {
  billedToday: { amount: number; count: number };
  collectedToday: { amount: number; byMethod: { method: string; amount: number }[] };
  dues: { amount: number; count: number; buckets: Record<DueBucket, number> };
  monthToDate: { amount: number; lastMonthSameDays: number };
};

const DAY = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
const round2 = (n: number) => Math.round(n * 100) / 100;

/** First day of the month and the same day-of-month last month, as YYYY-MM-DD. */
export function monthWindows(today: string) {
  const [y, m, d] = today.split("-").map(Number);
  const pad = (n: number) => String(n).padStart(2, "0");
  const thisStart = `${y}-${pad(m)}-01`;
  const py = m === 1 ? y - 1 : y;
  const pm = m === 1 ? 12 : m - 1;
  const lastDay = new Date(Date.UTC(py, pm, 0)).getUTCDate();
  const lastStart = `${py}-${pad(pm)}-01`;
  const lastSameDay = `${py}-${pad(pm)}-${pad(Math.min(d, lastDay))}`;
  return { thisStart, lastStart, lastSameDay };
}

export function dueBucket(invoiceDate: string, today: string): DueBucket {
  const age = daysBetween(invoiceDate, today);
  if (age <= 7) return "0_7";
  if (age <= 30) return "8_30";
  return "over_30";
}

export function summarizeMoney(invoices: MoneyInvoice[], payments: MoneyPayment[], today: string): MoneySummary {
  const { thisStart, lastStart, lastSameDay } = monthWindows(today);
  const billedToday = invoices.filter((i) => i.invoiceDate === today);

  const byMethod = new Map<string, number>();
  let collected = 0;
  for (const p of payments) {
    if (p.paidOn !== today) continue;
    collected += p.amount;
    byMethod.set(p.method, (byMethod.get(p.method) ?? 0) + p.amount);
  }

  const buckets: Record<DueBucket, number> = { "0_7": 0, "8_30": 0, over_30: 0 };
  let dueTotal = 0;
  let dueCount = 0;
  for (const i of invoices) {
    if (i.due <= 0.005) continue;
    dueTotal += i.due;
    dueCount += 1;
    buckets[dueBucket(i.invoiceDate, today)] += i.due;
  }

  const sum = (from: string, to: string) =>
    invoices.filter((i) => i.invoiceDate >= from && i.invoiceDate <= to).reduce((s, i) => s + i.total, 0);

  return {
    billedToday: { amount: round2(billedToday.reduce((s, i) => s + i.total, 0)), count: billedToday.length },
    collectedToday: {
      amount: round2(collected),
      byMethod: [...byMethod.entries()]
        .map(([method, amount]) => ({ method, amount: round2(amount) }))
        .sort((a, b) => b.amount - a.amount),
    },
    dues: {
      amount: round2(dueTotal),
      count: dueCount,
      buckets: { "0_7": round2(buckets["0_7"]), "8_30": round2(buckets["8_30"]), over_30: round2(buckets.over_30) },
    },
    monthToDate: { amount: round2(sum(thisStart, today)), lastMonthSameDays: round2(sum(lastStart, lastSameDay)) },
  };
}

/** "+12% on last month", "-5% on last month", or null when last month had nothing. */
export function compareToLastMonth(m: MoneySummary["monthToDate"]): string | null {
  if (m.lastMonthSameDays <= 0) return null;
  const pct = Math.round(((m.amount - m.lastMonthSameDays) / m.lastMonthSameDays) * 100);
  return `${pct >= 0 ? "+" : "−"}${Math.abs(pct)}% on the same days last month`;
}
