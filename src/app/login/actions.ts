"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { parseOtp, parseSignInIdentifier } from "@/lib/auth/identifier";

export type SignInState = {
  step: "identify" | "verify";
  identifier?: string;
  kind?: "phone" | "email";
  error?: string;
  notice?: string;
};

export async function signIn(prev: SignInState, formData: FormData): Promise<SignInState> {
  const intent = formData.get("intent");
  const raw = String(formData.get("identifier") ?? prev.identifier ?? "");
  const id = parseSignInIdentifier(raw);
  if (!id) {
    return { step: "identify", identifier: raw, error: "Enter a 10-digit mobile number or an email address." };
  }
  const supabase = await createClient();

  if (intent === "send" || intent === "resend") {
    const origin = (await headers()).get("origin") ?? "";
    const { error } =
      id.kind === "phone"
        ? await supabase.auth.signInWithOtp({ phone: id.e164 })
        : await supabase.auth.signInWithOtp({
            email: id.email,
            options: { emailRedirectTo: `${origin}/auth/callback` },
          });
    if (error) {
      return { step: "identify", identifier: raw, error: friendlyAuthError(error.message) };
    }
    return {
      step: "verify",
      identifier: raw,
      kind: id.kind,
      notice: id.kind === "phone" ? `We sent a code by SMS to +91 ${id.phone}.` : `We sent a code to ${id.email}.`,
    };
  }

  const token = parseOtp(String(formData.get("code") ?? ""));
  if (!token) {
    return { step: "verify", identifier: raw, kind: id.kind, error: "Enter the code from the message." };
  }
  const { error } =
    id.kind === "phone"
      ? await supabase.auth.verifyOtp({ phone: id.e164, token, type: "sms" })
      : await supabase.auth.verifyOtp({ email: id.email, token, type: "email" });
  if (error) {
    return { step: "verify", identifier: raw, kind: id.kind, error: friendlyAuthError(error.message) };
  }
  await supabase.rpc("accept_workshop_invites");
  redirect("/dashboard");
}

function friendlyAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("expired") || m.includes("invalid")) return "That code is wrong or has expired. Request a new one.";
  if (m.includes("rate") || m.includes("too many")) return "Too many attempts. Wait a minute and try again.";
  if (m.includes("sms") || m.includes("phone provider")) return "SMS sign-in isn't set up yet. Use your email for now.";
  return message;
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
