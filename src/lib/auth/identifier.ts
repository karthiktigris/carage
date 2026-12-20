import { normalizeIndianMobile } from "../contact/phone";

export type SignInIdentifier =
  | { kind: "phone"; phone: string; e164: string }
  | { kind: "email"; email: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Reads what someone typed in the sign-in box: an Indian mobile number or an email. */
export function parseSignInIdentifier(input: string | null | undefined): SignInIdentifier | null {
  const value = (input ?? "").trim();
  if (!value) return null;
  if (value.includes("@")) {
    const email = value.toLowerCase();
    return EMAIL.test(email) ? { kind: "email", email } : null;
  }
  const phone = normalizeIndianMobile(value);
  return phone ? { kind: "phone", phone, e164: `+91${phone}` } : null;
}

/** One-time codes from Supabase are 6 digits (configurable up to 10). */
export function parseOtp(input: string | null | undefined): string | null {
  const code = (input ?? "").replace(/\s/g, "");
  return /^\d{6,10}$/.test(code) ? code : null;
}
