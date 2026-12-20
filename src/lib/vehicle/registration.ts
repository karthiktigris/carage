// Indian registration numbers. Mirrors public.registration_is_standard.

/** Uppercase with spaces, dots and dashes removed: "tn 38 ax-0174" -> "TN38AX0174". */
export function normalizeRegistration(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

const STANDARD = /^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{1,4}$/;
const BHARAT_SERIES = /^[0-9]{2}BH[0-9]{4}[A-Z]{1,2}$/;

export function isStandardRegistration(reg: string): boolean {
  return STANDARD.test(reg) || BHARAT_SERIES.test(reg);
}
