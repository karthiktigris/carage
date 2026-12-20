"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { parseOtp, parseSignInIdentifier } from "@/lib/auth/identifier";
import { safeNext } from "@/lib/drvyn/data";
import { createClient } from "@/lib/supabase/server";

export type OwnerSignInState = {
  step: "identify" | "verify";
  identifier?: string;
  kind?: "phone" | "email";
  error?: string;
  notice?: string;
};

export async function ownerSignIn(prev: OwnerSignInState, formData: FormData): Promise<OwnerSignInState> {
  const intent = formData.get("intent");
  const next = safeNext(String(formData.get("next") ?? ""));
  const raw = String(formData.get("identifier") ?? prev.identifier ?? "");
  const id = parseSignInIdentifier(raw);
  if (!id) {
    return { step: "identify", identifier: raw, error: "Enter your 10-digit mobile number or an email address." };
  }
  const supabase = await createClient();

  if (intent === "send" || intent === "resend") {
    const origin = (await headers()).get("origin") ?? "";
    const { error } =
      id.kind === "phone"
        ? await supabase.auth.signInWithOtp({ phone: id.e164 })
        : await supabase.auth.signInWithOtp({
            email: id.email,
            options: { emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}` },
          });
    if (error) return { step: "identify", identifier: raw, error: friendlyError(error.message) };
    return {
      step: "verify",
      identifier: raw,
      kind: id.kind,
      notice:
        id.kind === "phone"
          ? `We sent a code on ${phoneChannel() === "whatsapp" ? "WhatsApp" : "SMS"} to +91 ${id.phone}.`
          : `We sent a code to ${id.email}.`,
    };
  }

  const token = parseOtp(String(formData.get("code") ?? ""));
  if (!token) return { step: "verify", identifier: raw, kind: id.kind, error: "Enter the code from the message." };
  const { error } =
    id.kind === "phone"
      ? await supabase.auth.verifyOtp({ phone: id.e164, token, type: "sms" })
      : await supabase.auth.verifyOtp({ email: id.email, token, type: "email" });
  if (error) return { step: "verify", identifier: raw, kind: id.kind, error: friendlyError(error.message) };
  await supabase.rpc("link_owner_accounts");
  redirect(next);
}

/**
 * Phone codes go out through Supabase's send-SMS hook, which sends them on
 * WhatsApp (src/app/api/auth/send-sms). This only picks the wording.
 */
function phoneChannel(): "sms" | "whatsapp" {
  return process.env.DRVYN_PHONE_CHANNEL === "whatsapp" ? "whatsapp" : "sms";
}

function friendlyError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("expired") || m.includes("invalid")) return "That code is wrong or has expired. Ask for a new one.";
  if (m.includes("rate") || m.includes("too many")) return "Too many attempts. Wait a minute and try again.";
  if (m.includes("sms") || m.includes("phone provider") || m.includes("whatsapp"))
    return "Codes on your phone aren't switched on yet. Use your email address for now.";
  return message;
}

export async function ownerSignOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/drvyn");
}
