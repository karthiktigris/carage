// VIN validation (ISO 3779). Mirrors public.vin_is_well_formed and
// public.vin_check_digit_valid in the database.

const VIN_PATTERN = /^[A-HJ-NPR-Z0-9]{17}$/;

const TRANSLITERATION: Record<string, number> = {
  A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8,
  J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9,
  S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9,
};
const WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];

/** Uppercase and strip spaces and dashes, as typed or scanned from a chassis plate. */
export function normalizeVin(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, "");
}

export function isWellFormedVin(vin: string): boolean {
  return VIN_PATTERN.test(vin);
}

/**
 * North American check digit at position 9. Many vehicles built for India
 * don't use it, so treat a mismatch as a warning, not an error.
 */
export function hasValidCheckDigit(vin: string): boolean {
  if (!isWellFormedVin(vin)) return false;
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    const ch = vin[i];
    const value = /\d/.test(ch) ? Number(ch) : TRANSLITERATION[ch];
    sum += value * WEIGHTS[i];
  }
  const remainder = sum % 11;
  const expected = remainder === 10 ? "X" : String(remainder);
  return vin[8] === expected;
}

export type VinCheck =
  | { ok: true; vin: string; checkDigitValid: boolean }
  | { ok: false; vin: string; reason: "length" | "characters" };

export function checkVin(input: string): VinCheck {
  const vin = normalizeVin(input);
  if (vin.length !== 17) return { ok: false, vin, reason: "length" };
  if (!isWellFormedVin(vin)) return { ok: false, vin, reason: "characters" };
  return { ok: true, vin, checkDigitValid: hasValidCheckDigit(vin) };
}
