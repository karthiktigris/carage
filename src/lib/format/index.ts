// Display helpers. Workshops are in India, so dates and times show in IST
// whatever the server's time zone.

const TZ = "Asia/Kolkata";

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "";
  const d = typeof value === "string" ? new Date(value.length === 10 ? `${value}T00:00:00+05:30` : value) : value;
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: TZ }).format(d);
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "";
  const d = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: TZ,
  }).format(d);
}

export function formatRupees(value: number | string | null | undefined): string {
  const n = Number(value ?? 0);
  return `₹${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(n)}`;
}

export function formatKm(value: number | null | undefined): string {
  if (value == null) return "";
  return `${new Intl.NumberFormat("en-IN").format(value)} km`;
}

/** "TN38AX0174" -> "TN 38 AX 0174"; Bharat series "24BH7640F" -> "24 BH 7640 F"; anything else as is. */
export function formatPlate(reg: string): string {
  const std = /^([A-Z]{2})([0-9]{1,2})([A-Z]{0,3})([0-9]{1,4})$/.exec(reg);
  if (std) return [std[1], std[2], std[3], std[4]].filter(Boolean).join(" ");
  const bh = /^([0-9]{2})(BH)([0-9]{4})([A-Z]{1,2})$/.exec(reg);
  if (bh) return bh.slice(1).join(" ");
  return reg;
}

/** "9876543210" -> "98765 43210" */
export function formatPhone(phone: string | null | undefined): string {
  if (!phone) return "";
  return /^\d{10}$/.test(phone) ? `${phone.slice(0, 5)} ${phone.slice(5)}` : phone;
}

/** Today's date in IST as YYYY-MM-DD. */
export function todayInIndia(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(now);
}

/** Days from today (IST) to a YYYY-MM-DD date; negative when past. */
export function daysUntil(date: string, now = new Date()): number {
  const today = Date.parse(`${todayInIndia(now)}T00:00:00Z`);
  return Math.round((Date.parse(`${date}T00:00:00Z`) - today) / 86_400_000);
}

/** A datetime-local value ("2026-12-20T17:30"), entered in IST, as an ISO timestamp. */
export function istLocalToIso(local: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null;
  return new Date(`${local}:00+05:30`).toISOString();
}
