// Running costs: mileage from fuel logs, spend by group and month, cost per
// km, and the CSV export. Pure functions so they're easy to test.
import type { HistoryVisit } from "./car";

export type FuelLog = {
  id: string;
  filled_on: string;
  odometer_km: number | null;
  quantity: number;
  unit: "l" | "kg" | "kwh";
  amount: number;
  full_tank: boolean;
  charger: "home" | "public" | null;
  note: string | null;
};

export type ExpenseCategory =
  | "insurance" | "tolls" | "parking" | "wash" | "service" | "repairs" | "tyres" | "accessories" | "fines" | "loan" | "other";

export type Expense = {
  id: string;
  spent_on: string;
  category: ExpenseCategory;
  amount: number;
  odometer_km: number | null;
  note: string | null;
};

export const CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  insurance: "Insurance", tolls: "Tolls and FASTag", parking: "Parking", wash: "Wash", service: "Service",
  repairs: "Repairs", tyres: "Tyres", accessories: "Accessories", fines: "Fines", loan: "Loan EMI", other: "Other",
};

export type Group = "fuel" | "workshop" | "insurance" | "other";
export const GROUP_LABEL: Record<Group, string> = {
  fuel: "Fuel and charging", workshop: "Service and repairs", insurance: "Insurance", other: "Tolls, parking and more",
};

function groupOf(c: ExpenseCategory): Group {
  if (c === "insurance") return "insurance";
  if (c === "service" || c === "repairs" || c === "tyres") return "workshop";
  return "other";
}

export const UNIT_LABEL = { l: "l", kg: "kg", kwh: "kWh" } as const;
export const EFFICIENCY_LABEL = { l: "km/l", kg: "km/kg", kwh: "km/kWh" } as const;

export type MileagePoint = { on: string; km: number; quantity: number; efficiency: number; unit: FuelLog["unit"] };

/**
 * Efficiency between full fills: km since the previous full fill divided by
 * everything put in since then. Partial fills count toward the next full one.
 */
export function mileage(logs: FuelLog[]): MileagePoint[] {
  const out: MileagePoint[] = [];
  for (const unit of ["l", "kg", "kwh"] as const) {
    const sorted = logs.filter((l) => l.unit === unit && l.odometer_km != null).sort((a, b) => a.odometer_km! - b.odometer_km!);
    let lastFull: FuelLog | null = null;
    let added = 0;
    for (const l of sorted) {
      if (lastFull) added += l.quantity;
      if (!l.full_tank) continue;
      if (lastFull && added > 0) {
        const km = l.odometer_km! - lastFull.odometer_km!;
        if (km > 0) out.push({ on: l.filled_on, km, quantity: added, efficiency: Math.round((km / added) * 10) / 10, unit });
      }
      lastFull = l;
      added = 0;
    }
  }
  return out.sort((a, b) => a.on.localeCompare(b.on));
}

export function averageEfficiency(points: MileagePoint[]): number | null {
  const km = points.reduce((s, p) => s + p.km, 0);
  const q = points.reduce((s, p) => s + p.quantity, 0);
  return q > 0 ? Math.round((km / q) * 10) / 10 : null;
}

export type Spend = { on: string; group: Group; amount: number; label: string };

/** Every rupee spent on the car, from the owner's logs and their own workshop bills. */
export function allSpend(fuel: FuelLog[], expenses: Expense[], visits: HistoryVisit[]): Spend[] {
  return [
    ...fuel.map((f) => ({ on: f.filled_on, group: "fuel" as const, amount: f.amount, label: f.unit === "kwh" ? "Charging" : "Fuel" })),
    ...expenses.map((e) => ({ on: e.spent_on, group: groupOf(e.category), amount: e.amount, label: CATEGORY_LABEL[e.category] })),
    ...visits
      .filter((v) => v.own_visit && (v.total_amount ?? 0) > 0)
      .map((v) => ({ on: v.opened_at.slice(0, 10), group: "workshop" as const, amount: v.total_amount!, label: `Workshop: ${v.workshop_name}` })),
  ];
}

export type CostSummary = {
  total: number;
  byGroup: { group: Group; amount: number; share: number }[];
  months: { month: string; label: string; amount: number }[];
  kmDriven: number | null;
  perKm: number | null;
};

const MONTH = new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: "UTC" });

/** Spend from `from` (inclusive) to `to` (inclusive), and the last six months up to `to`. */
export function summarise(spend: Spend[], odometerReadings: { on: string; km: number }[], from: string, to: string): CostSummary {
  const inRange = spend.filter((s) => s.on >= from && s.on <= to);
  const total = inRange.reduce((s, x) => s + x.amount, 0);
  const groups: Group[] = ["fuel", "workshop", "insurance", "other"];
  const byGroup = groups
    .map((g) => {
      const amount = inRange.filter((s) => s.group === g).reduce((s, x) => s + x.amount, 0);
      return { group: g, amount, share: total ? amount / total : 0 };
    })
    .filter((g) => g.amount > 0);

  const end = new Date(`${to.slice(0, 7)}-01T00:00:00Z`);
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(end);
    d.setUTCMonth(d.getUTCMonth() - (5 - i));
    const key = d.toISOString().slice(0, 7);
    return { month: key, label: MONTH.format(d), amount: spend.filter((s) => s.on.startsWith(key)).reduce((s, x) => s + x.amount, 0) };
  });

  const readings = odometerReadings.filter((r) => r.on >= from && r.on <= to).map((r) => r.km);
  const kmDriven = readings.length >= 2 ? Math.max(...readings) - Math.min(...readings) : null;
  const perKm = kmDriven && kmDriven > 0 ? Math.round((total / kmDriven) * 100) / 100 : null;
  return { total, byGroup, months, kmDriven, perKm };
}

function csvCell(v: string | number | null | undefined): string {
  const s = v == null ? "" : String(v);
  // Quote when needed; a leading = + - @ is neutralised so spreadsheets don't run it as a formula.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** One CSV with workshop visits, fuel and expenses, oldest first. */
export function toCsv(plate: string, fuel: FuelLog[], expenses: Expense[], visits: HistoryVisit[]): string {
  const rows: (string | number | null)[][] = [];
  for (const v of visits) {
    rows.push([v.opened_at.slice(0, 10), "Workshop visit", v.workshop_name, v.odometer_km, null, null, v.own_visit ? v.total_amount : null,
      [...v.labour, ...v.parts].join("; ")]);
  }
  for (const f of fuel) {
    rows.push([f.filled_on, f.unit === "kwh" ? "Charging" : "Fuel", f.charger ?? (f.full_tank ? "Full tank" : "Part fill"), f.odometer_km, f.quantity, UNIT_LABEL[f.unit], f.amount, f.note]);
  }
  for (const e of expenses) {
    rows.push([e.spent_on, "Expense", CATEGORY_LABEL[e.category], e.odometer_km, null, null, e.amount, e.note]);
  }
  rows.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  const header = ["Date", "Type", "Detail", "Odometer (km)", "Quantity", "Unit", "Amount (Rs)", "Notes"];
  return [`# ${plate}`, header, ...rows].map((r) => (typeof r === "string" ? r : r.map(csvCell).join(","))).join("\r\n") + "\r\n";
}
