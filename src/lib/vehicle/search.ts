// Turns what an advisor types in the lookup box into the searches to run:
// a plate, a mobile number, a VIN, a name, or several of these at once.
import { normalizeRegistration } from "./registration";
import { normalizeVin } from "./vin";

export type LookupQuery = {
  /** Plate fragment, normalised (letters and digits only). */
  plate: string | null;
  /** Mobile number digits (last 10 when longer), at least 4. */
  phone: string | null;
  /** VIN fragment, normalised; only when it could be part of a VIN. */
  vin: string | null;
  /** Name words, safe to put in a filter. */
  name: string | null;
};

export function parseLookupQuery(input: string): LookupQuery {
  const raw = input.trim();
  const empty: LookupQuery = { plate: null, phone: null, vin: null, name: null };
  if (raw.length < 2) return empty;

  const digitsOnly = raw.replace(/[\s+\-()]/g, "");
  if (/^\d+$/.test(digitsOnly)) {
    let digits = digitsOnly;
    if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
    if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
    // A number could also be the tail of a plate ("0174").
    return {
      plate: digits.length <= 4 ? digits : null,
      phone: digits.length >= 4 ? digits.slice(-10) : null,
      vin: digits.length >= 6 ? digits : null,
      name: null,
    };
  }

  const plate = normalizeRegistration(raw);
  const vin = normalizeVin(raw).replace(/[^A-Z0-9]/g, "");
  const name = raw.replace(/[^\p{L}\p{N} .']/gu, "").replace(/\s+/g, " ").trim();
  const hasDigit = /\d/.test(raw);
  return {
    plate: plate.length >= 2 ? plate : null,
    phone: null,
    // VIN fragments are long and never contain I, O or Q.
    vin: hasDigit && vin.length >= 6 && /^[A-HJ-NPR-Z0-9]+$/.test(vin) ? vin : null,
    // Names are searched only when there is no digit in the query.
    name: !hasDigit && name.length >= 2 ? name : null,
  };
}
