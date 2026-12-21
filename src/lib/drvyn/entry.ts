// A fuel, charging or expense entry as the phone sends it (also when it was
// saved offline and sent later). Validated here and on the server.
import type { ExpenseCategory } from "./costs";

export type EntryInput =
  | { kind: "fuel"; clientId: string; carId: string; on: string; odometerKm: number | null; quantity: number; unit: "l" | "kg" | "kwh"; amount: number; fullTank: boolean; charger: "home" | "public" | null; note: string | null }
  | { kind: "expense"; clientId: string; carId: string; on: string; odometerKm: number | null; category: ExpenseCategory; amount: number; note: string | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CATEGORIES: ExpenseCategory[] = ["insurance", "tolls", "parking", "wash", "service", "repairs", "tyres", "accessories", "fines", "loan", "other"];

export type EntryCheck = { ok: true; entry: EntryInput } | { ok: false; errors: Record<string, string> };

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[,\s₹]/g, ""));
  return Number.isFinite(n) ? n : NaN;
}

export function checkEntry(raw: Record<string, unknown>, today: string): EntryCheck {
  const errors: Record<string, string> = {};
  const clientId = String(raw.clientId ?? "");
  const carId = String(raw.carId ?? "");
  if (!UUID.test(clientId) || !UUID.test(carId)) errors.form = "Something went wrong with this entry. Try again.";
  const on = String(raw.on ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(on)) errors.on = "Enter the date.";
  else if (on > today) errors.on = "The date can't be in the future.";
  const odometerKm = num(raw.odometerKm);
  if (odometerKm !== null && (!Number.isInteger(odometerKm) || odometerKm < 0)) errors.odometerKm = "Enter whole kilometres.";
  const amount = num(raw.amount);
  if (amount === null || Number.isNaN(amount) || amount < 0 || amount > 10_000_000) errors.amount = "Enter the amount in rupees.";
  const note = String(raw.note ?? "").trim().slice(0, 500) || null;

  if (raw.kind === "fuel") {
    const quantity = num(raw.quantity);
    const unit = raw.unit === "kg" || raw.unit === "kwh" ? raw.unit : raw.unit === "l" ? "l" : null;
    if (!unit) errors.unit = "Choose the fuel.";
    if (quantity === null || Number.isNaN(quantity) || quantity <= 0 || quantity > 2000) errors.quantity = unit === "kwh" ? "Enter the kWh charged." : "Enter how much you filled.";
    const charger = unit === "kwh" && (raw.charger === "home" || raw.charger === "public") ? raw.charger : null;
    if (Object.keys(errors).length) return { ok: false, errors };
    return { ok: true, entry: { kind: "fuel", clientId, carId, on, odometerKm, quantity: quantity!, unit: unit!, amount: amount!, fullTank: raw.fullTank !== false && raw.fullTank !== "false", charger, note } };
  }
  if (raw.kind === "expense") {
    const category = CATEGORIES.includes(raw.category as ExpenseCategory) ? (raw.category as ExpenseCategory) : null;
    if (!category) errors.category = "Choose what it was for.";
    if (Object.keys(errors).length) return { ok: false, errors };
    return { ok: true, entry: { kind: "expense", clientId, carId, on, odometerKm, category: category!, amount: amount!, note } };
  }
  return { ok: false, errors: { form: "Unknown entry type." } };
}
