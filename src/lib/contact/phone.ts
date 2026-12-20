// Indian mobile numbers. Customers are merged by the normalised number.

/**
 * Returns the 10-digit mobile number, or null when the input isn't a valid
 * Indian mobile. Accepts +91 / 91 / 0 prefixes and stray punctuation.
 */
export function normalizeIndianMobile(input: string | null | undefined): string | null {
  if (!input) return null;
  let digits = input.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}
