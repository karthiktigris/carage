// Field parsers for the cleaned OKMechanic CSV export.

export type Row = Record<string, string>;

export function clean(value: string | undefined | null): string | null {
  if (value == null) return null;
  const v = value.trim().replace(/\s+/g, " ");
  return v === "" ? null : v;
}

/** "1,24,652.00" -> 124652. Returns null for blanks and junk. */
export function money(value: string | undefined | null): number | null {
  const v = clean(value);
  if (v == null) return null;
  const n = Number(v.replace(/,/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

/** "18%", "018%", "18" -> 18; "%" -> null. */
export function percent(value: string | undefined | null): number | null {
  const v = clean(value)?.replace("%", "");
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
}

/** "3 LTR" -> { qty: 3, unit: "LTR" }; "1" -> { qty: 1, unit: null }. */
export function quantity(value: string | undefined | null): { qty: number; unit: string | null } {
  const v = clean(value);
  if (!v) return { qty: 1, unit: null };
  const m = v.match(/^(-?[\d.,]+)\s*([A-Za-z]+)?$/);
  if (!m) return { qty: 1, unit: null };
  const qty = Number(m[1].replace(/,/g, ""));
  return { qty: Number.isFinite(qty) ? qty : 1, unit: m[2]?.toUpperCase() ?? null };
}

export function integer(value: string | undefined | null): number | null {
  const v = clean(value);
  if (!v) return null;
  const n = Math.round(Number(v.replace(/,/g, "")));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** ISO date (YYYY-MM-DD) or null. */
export function isoDate(value: string | undefined | null): string | null {
  const v = clean(value);
  return v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
}

const STATUS: Record<string, string> = {
  DRAFT: "draft",
  CREATED: "draft",
  "ESTIMATE SENT": "estimate_sent",
  "IN PROGRESS": "in_progress",
  "ON HOLD": "on_hold",
  READY: "ready",
  DELIVERED: "delivered",
  INVOICED: "invoiced",
  CLOSED: "closed",
  RETURNED: "returned",
  OUTSOURCED: "outsourced",
  REOPEN: "reopened",
  REOPENED: "reopened",
  DELETED: "cancelled",
};

export function jobStatus(value: string | undefined | null): string | null {
  const v = clean(value)?.toUpperCase();
  return v ? (STATUS[v] ?? null) : null;
}

const FUEL: Record<string, string> = {
  PETROL: "petrol",
  DIESEL: "diesel",
  CNG: "cng",
  LPG: "lpg",
  ELECTRIC: "electric",
  EV: "electric",
  HYBRID: "hybrid",
};

export function fuelType(value: string | undefined | null): string | null {
  const v = clean(value)?.toUpperCase();
  return v ? (FUEL[v] ?? "other") : null;
}

/** Free-text model to a stable key: "Swift  Dzire" / "swift-dzire" -> "SWIFT DZIRE". */
export function modelName(value: string | undefined | null): string | null {
  const v = clean(value);
  if (!v) return null;
  return v.toUpperCase().replace(/[-_.]+/g, " ").replace(/\s+/g, " ").trim() || null;
}

export function customerType(value: string | undefined | null): "individual" | "company" | null {
  const v = clean(value)?.toUpperCase();
  if (v === "COMPANY") return "company";
  if (v === "INDIVIDUAL") return "individual";
  return null;
}
