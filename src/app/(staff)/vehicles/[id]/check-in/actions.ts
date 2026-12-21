"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireActiveOutlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { normalizeIndianMobile } from "@/lib/contact/phone";
import { parseCheckIn } from "@/lib/jobs/check-in";
import { createClient } from "@/lib/supabase/server";
import { checkVin } from "@/lib/vehicle/vin";

export type CheckInState = { errors?: Record<string, string> };

function text(fd: FormData, key: string) {
  return String(fd.get(key) ?? "").trim();
}

function friendly(message: string): string {
  if (message.includes("open_job_card") && message.includes("does not exist"))
    return "Check-in isn't switched on yet: the database update for job cards and photos still needs to be applied.";
  if (message.includes("VIN required")) return "Save the VIN before checking in.";
  return message;
}

export async function checkIn(_prev: CheckInState, fd: FormData): Promise<CheckInState> {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "vehicles.write") || !can(active.role, "jobs.write")) {
    return { errors: { form: "Your role can't check vehicles in." } };
  }
  const vehicleId = text(fd, "vehicleId");
  const supabase = await createClient();
  const { data: vehicle } = await supabase
    .from("vehicles")
    .select("id, vin, customer_id")
    .eq("id", vehicleId)
    .eq("workshop_id", active.workshopId)
    .maybeSingle();
  if (!vehicle) return { errors: { form: "Vehicle not found in this outlet." } };

  const parsed = parseCheckIn(
    {
      jobId: text(fd, "jobId"),
      odometer: text(fd, "odometer"),
      fuel: text(fd, "fuel"),
      complaint: text(fd, "complaint"),
      belongings: fd.getAll("belongings").map(String),
      belongingsOther: text(fd, "belongingsOther"),
      promisedAt: text(fd, "promisedAt"),
      photos: text(fd, "photos"),
      signaturePath: text(fd, "signaturePath"),
      signedName: text(fd, "signedName"),
    },
    active.workshopId,
  );
  const errors: Record<string, string> = parsed.ok ? {} : { ...parsed.errors };

  // VIN still pending on an imported car: capture it now.
  let vin: string | null = null;
  if (!vehicle.vin) {
    const c = checkVin(text(fd, "vin"));
    if (!c.ok) errors.vin = c.reason === "length" ? "Enter the 17-character VIN." : "Only letters and digits, never I, O or Q.";
    else vin = c.vin;
  }

  // No owner linked yet: take one now (merged by mobile number).
  let ownerPhone: string | null = null;
  const ownerName = text(fd, "ownerName");
  if (!vehicle.customer_id) {
    ownerPhone = normalizeIndianMobile(text(fd, "ownerPhone"));
    if (!ownerPhone) errors.ownerPhone = "Enter the owner's 10-digit mobile number.";
    if (!ownerName) errors.ownerName = "Enter the owner's name.";
  }
  if (Object.keys(errors).length || !parsed.ok) return { errors };
  const d = parsed.data;

  if (vin) {
    const { data: clash } = await supabase
      .from("vehicles").select("id").eq("workshop_id", active.workshopId).eq("vin", vin).neq("id", vehicle.id).maybeSingle();
    if (clash) return { errors: { vin: "Another vehicle in this outlet already has this VIN. Check the chassis plate." } };
    const { error } = await supabase.from("vehicles").update({ vin }).eq("id", vehicle.id);
    if (error) return { errors: { vin: error.message } };
  }

  let customerId = vehicle.customer_id as string | null;
  if (!customerId && ownerPhone) {
    const { data: existing } = await supabase
      .from("customers").select("id").eq("workshop_id", active.workshopId).eq("phone", ownerPhone).maybeSingle();
    if (existing) customerId = existing.id;
    else {
      const { data: created, error } = await supabase
        .from("customers").insert({ workshop_id: active.workshopId, name: ownerName, phone: ownerPhone }).select("id").single();
      if (error) return { errors: { form: error.message } };
      customerId = created.id;
    }
    const { error } = await supabase.from("vehicles").update({ customer_id: customerId }).eq("id", vehicle.id);
    if (error) return { errors: { form: error.message } };
  }

  const { error } = await supabase.rpc("open_job_card", {
    p_id: d.jobId,
    p_vehicle_id: vehicle.id,
    p_odometer_km: d.odometerKm,
    p_fuel_level_pct: d.fuelPct,
    p_customer_remark: d.complaint,
    p_belongings: d.belongings,
    p_promised_at: d.promisedAt,
    p_photos: d.photos,
    p_signature_path: d.signaturePath,
    p_signed_name: d.signedName,
  });
  if (error) return { errors: { form: friendly(error.message) } };

  // Booked from the DRVYN app: mark the request as checked in on this job card.
  const bookingId = text(fd, "bookingId");
  if (bookingId) await supabase.rpc("staff_booking_checked_in", { p_booking: bookingId, p_job: d.jobId });

  // Consent for WhatsApp service updates (DPDP: logged per purpose).
  if (fd.get("whatsappConsent") === "on" && customerId) {
    await supabase.from("customer_consents").insert({
      workshop_id: active.workshopId,
      customer_id: customerId,
      purpose: "service_updates",
      granted: true,
      channel: "counter",
    });
    await supabase.from("customers").update({ whatsapp_opt_in: true }).eq("id", customerId);
  }

  revalidatePath(`/vehicles/${vehicle.id}`);
  revalidatePath("/dashboard");
  redirect(`/jobs/${d.jobId}?checkedIn=1`);
}
