import { checkVin } from "./vin";

/** Pulls a 17-character VIN out of whatever a chassis-plate barcode holds. */
export function vinFromBarcode(raw: string): string | null {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, " ");
  // Code 39 VIN labels often carry a leading "I" (import) marker: drop it.
  for (const token of cleaned.split(/\s+/)) {
    const t = token.length === 18 && token.startsWith("I") ? token.slice(1) : token;
    if (checkVin(t).ok) return t;
  }
  const squashed = cleaned.replace(/\s+/g, "");
  const m = /[A-HJ-NPR-Z0-9]{17}/.exec(squashed);
  return m ? m[0] : null;
}
