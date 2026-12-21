"use server";

import { revalidatePath } from "next/cache";
import { requireActiveOutlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { isGstin, normalizeGstin } from "@/lib/billing/gst";
import { createClient } from "@/lib/supabase/server";

export type SettingsState = { errors?: Record<string, string>; error?: string; saved?: number };

function text(fd: FormData, key: string) {
  return String(fd.get(key) ?? "").trim();
}

export async function saveBillingSettings(_prev: SettingsState, fd: FormData): Promise<SettingsState> {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "workshop.settings")) return { error: "Only the owner can change billing settings." };
  const errors: Record<string, string> = {};
  const gstin = normalizeGstin(text(fd, "gstin"));
  if (gstin && !isGstin(gstin)) errors.gstin = "A GSTIN has 15 characters and starts with the 2-digit state code.";
  const stateCode = text(fd, "stateCode") || null;
  if (stateCode && !/^\d{2}$/.test(stateCode)) errors.stateCode = "Choose the state.";
  const pincode = text(fd, "pincode") || null;
  if (pincode && !/^[1-9]\d{5}$/.test(pincode)) errors.pincode = "Enter the 6-digit PIN code.";
  const prefix = text(fd, "invoicePrefix").toUpperCase();
  if (!/^[A-Z0-9]{1,5}$/.test(prefix)) errors.invoicePrefix = "1 to 5 letters or digits, like INV.";
  if (Object.keys(errors).length) return { errors };

  const supabase = await createClient();
  const { error } = await supabase
    .from("workshops")
    .update({
      legal_name: text(fd, "legalName") || null,
      gstin,
      state_code: gstin ? gstin.slice(0, 2) : stateCode,
      phone: text(fd, "phone") || null,
      email: text(fd, "email") || null,
      address: text(fd, "address") || null,
      city: text(fd, "city") || null,
      state: text(fd, "state") || null,
      pincode,
      invoice_prefix: prefix,
      upi_id: text(fd, "upiId") || null,
      bank_details: text(fd, "bankDetails") || null,
      invoice_terms: text(fd, "invoiceTerms") || null,
    })
    .eq("id", active.workshopId);
  if (error) return { error: error.message.includes("column") ? "Apply the billing database update in Supabase first." : error.message };
  revalidatePath("/billing/settings");
  return { saved: Date.now() };
}
