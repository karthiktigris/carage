import { NextResponse, type NextRequest } from "next/server";
import { verifyWebhook, whatsappOtpMessage } from "@/lib/auth/webhook";

// Supabase Auth "Send SMS" hook: Supabase calls this instead of an SMS
// provider, and the sign-in code goes out on WhatsApp through Meta's Cloud
// API (WhatsApp isn't SMS, so no DLT registration is needed).
// Setup: docs/drvyn.md. Until the environment variables are set, phone
// sign-in answers with an error and people use email codes.
export async function POST(request: NextRequest) {
  const secret = process.env.SEND_SMS_HOOK_SECRET ?? "";
  const body = await request.text();
  const ok = verifyWebhook(
    secret,
    {
      id: request.headers.get("webhook-id"),
      timestamp: request.headers.get("webhook-timestamp"),
      signature: request.headers.get("webhook-signature"),
    },
    body,
  );
  if (!ok) return hookError(401, "Invalid signature");

  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const template = process.env.WHATSAPP_OTP_TEMPLATE ?? "drvyn_login";
  if (!token || !phoneNumberId) return hookError(503, "WhatsApp sign-in codes are not set up yet");

  let payload: { user?: { phone?: string }; sms?: { otp?: string } };
  try {
    payload = JSON.parse(body);
  } catch {
    return hookError(400, "Unreadable hook payload");
  }
  const phone = payload.user?.phone;
  const otp = payload.sms?.otp;
  if (!phone || !otp) return hookError(400, "Missing phone or code");

  const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(whatsappOtpMessage(phone, otp, template, process.env.WHATSAPP_OTP_LANGUAGE ?? "en")),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error("WhatsApp send failed", res.status, detail.slice(0, 500));
    return hookError(502, "Couldn't send the code on WhatsApp. Try email instead.");
  }
  return NextResponse.json({});
}

function hookError(status: number, message: string) {
  return NextResponse.json({ error: { http_code: status, message } }, { status });
}
