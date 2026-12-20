"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireActiveOutlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { normalizeIndianMobile } from "@/lib/contact/phone";
import { createClient } from "@/lib/supabase/server";
import { isStandardRegistration, normalizeRegistration } from "@/lib/vehicle/registration";
import { checkVin } from "@/lib/vehicle/vin";

export type VehicleFormState = {
  errors?: Record<string, string>;
  error?: string;
  values?: Record<string, string>;
  /** Existing vehicle with the same plate or VIN, to link to. */
  existingId?: string;
  saved?: number;
};

const FUELS = ["petrol", "diesel", "cng", "lpg", "electric", "hybrid", "other"];
const TRANSMISSIONS = ["manual", "automatic", "amt", "cvt", "dct", "other"];

function text(fd: FormData, key: string) {
  return String(fd.get(key) ?? "").trim();
}

function dateOrNull(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

async function resolveModel(supabase: Awaited<ReturnType<typeof createClient>>, makeId: string | null, model: string) {
  if (!makeId || !model) return { model_id: null, model_text: model || null };
  const { data } = await supabase.from("vehicle_models").select("id").eq("make_id", makeId).ilike("name", model).limit(1);
  if (data?.[0]) return { model_id: data[0].id as string, model_text: null };
  const { data: alias } = await supabase.from("vehicle_model_aliases").select("model_id").eq("make_id", makeId).eq("alias", model).limit(1);
  if (alias?.[0]) return { model_id: alias[0].model_id as string, model_text: null };
  return { model_id: null, model_text: model };
}

/** Fields shared by new and edit; returns errors keyed by field name. */
function readVehicleFields(fd: FormData, vinRequired: boolean) {
  const errors: Record<string, string> = {};
  const plateRaw = text(fd, "plate");
  const plate = normalizeRegistration(plateRaw);
  if (!plate) errors.plate = "Enter the number plate.";
  else if (!isStandardRegistration(plate)) errors.plate = "That isn't an Indian plate format, like TN 38 AX 0174 or 24 BH 7640 F.";

  const vinRaw = text(fd, "vin");
  let vin: string | null = null;
  if (vinRaw) {
    const c = checkVin(vinRaw);
    if (!c.ok) errors.vin = c.reason === "length" ? "A VIN has exactly 17 characters." : "Only letters and digits, never I, O or Q.";
    else vin = c.vin;
  } else if (vinRequired) {
    errors.vin = "The VIN is required. It's on the chassis plate and the RC.";
  }

  const yearRaw = text(fd, "year");
  const year = yearRaw ? Number(yearRaw) : null;
  if (year != null && (!Number.isInteger(year) || year < 1950 || year > new Date().getFullYear() + 1)) errors.year = "Enter a year like 2019.";

  const fuel = text(fd, "fuel");
  const transmission = text(fd, "transmission");
  return {
    errors,
    fields: {
      registration_no: plate,
      registration_raw: plateRaw || null,
      vin,
      make_id: text(fd, "makeId") || null,
      model: text(fd, "model"),
      fuel_type: FUELS.includes(fuel) ? fuel : null,
      transmission: TRANSMISSIONS.includes(transmission) ? transmission : null,
      manufacture_year: year,
      colour: text(fd, "colour") || null,
      insurance_expiry_on: dateOrNull(text(fd, "insuranceExpiry")),
      puc_expiry_on: dateOrNull(text(fd, "pucExpiry")),
      next_service_due_on: dateOrNull(text(fd, "nextServiceDue")),
    },
  };
}

function valuesOf(fd: FormData) {
  const values: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string" && !k.startsWith("$")) values[k] = v;
  return values;
}

function friendlyDbError(message: string): string {
  if (message.includes("vehicles_workshop_vin_key")) return "Another vehicle in this outlet already has this VIN.";
  if (message.includes("vehicles_workshop_id_registration_no_key")) return "A vehicle with this plate is already on your books.";
  return message;
}

export async function createVehicle(_prev: VehicleFormState, fd: FormData): Promise<VehicleFormState> {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "vehicles.write")) return { error: "Your role can't add vehicles." };
  const values = valuesOf(fd);
  const { errors, fields } = readVehicleFields(fd, true);

  const phone = normalizeIndianMobile(text(fd, "phone"));
  const name = text(fd, "customerName");
  if (!phone) errors.phone = "Enter the owner's 10-digit mobile number.";
  if (!name) errors.customerName = "Enter the owner's name.";
  if (Object.keys(errors).length) return { errors, values };

  const supabase = await createClient();
  const ws = active.workshopId;

  const { data: samePlate } = await supabase
    .from("vehicles").select("id").eq("workshop_id", ws).eq("registration_no", fields.registration_no).maybeSingle();
  if (samePlate) return { values, existingId: samePlate.id, errors: { plate: "This plate is already on your books." } };
  const { data: sameVin } = await supabase
    .from("vehicles").select("id").eq("workshop_id", ws).eq("vin", fields.vin!).maybeSingle();
  if (sameVin) return { values, existingId: sameVin.id, errors: { vin: "Another vehicle in this outlet has this VIN." } };

  // Customers are merged by mobile number within the outlet.
  let customerId: string;
  const { data: existing } = await supabase.from("customers").select("id").eq("workshop_id", ws).eq("phone", phone!).maybeSingle();
  if (existing) {
    customerId = existing.id;
  } else {
    const { data: created, error } = await supabase
      .from("customers")
      .insert({ workshop_id: ws, name, phone, email: text(fd, "email") || null })
      .select("id")
      .single();
    if (error) return { values, error: error.message };
    customerId = created.id;
  }

  const { model, ...rest } = fields;
  const modelFields = await resolveModel(supabase, fields.make_id, model);
  const { data: vehicle, error } = await supabase
    .from("vehicles")
    .insert({ ...rest, ...modelFields, workshop_id: ws, customer_id: customerId, vin_status: "captured" })
    .select("id")
    .single();
  if (error) return { values, error: friendlyDbError(error.message) };

  revalidatePath("/vehicles");
  redirect(fd.get("intent") === "checkin" ? `/vehicles/${vehicle.id}/check-in` : `/vehicles/${vehicle.id}`);
}

export async function updateVehicle(_prev: VehicleFormState, fd: FormData): Promise<VehicleFormState> {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "vehicles.write")) return { error: "Your role can't change vehicles." };
  const id = text(fd, "vehicleId");
  const values = valuesOf(fd);
  const supabase = await createClient();
  const { data: current } = await supabase
    .from("vehicles").select("id, vin").eq("id", id).eq("workshop_id", active.workshopId).maybeSingle();
  if (!current) return { error: "Vehicle not found in this outlet." };

  // Once captured, a VIN can be corrected but not removed.
  const { errors, fields } = readVehicleFields(fd, current.vin != null);
  if (Object.keys(errors).length) return { errors, values };

  const { model, ...rest } = fields;
  const modelFields = await resolveModel(supabase, fields.make_id, model);
  const update: Record<string, unknown> = { ...rest, ...modelFields, needs_review: false };
  if (!fields.vin) delete update.vin;
  const { error } = await supabase.from("vehicles").update(update).eq("id", id).eq("workshop_id", active.workshopId);
  if (error) return { values, error: friendlyDbError(error.message) };

  revalidatePath(`/vehicles/${id}`);
  redirect(`/vehicles/${id}`);
}

/** Quick VIN capture from the vehicle page. */
export async function captureVin(_prev: VehicleFormState, fd: FormData): Promise<VehicleFormState> {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "vehicles.write")) return { error: "Your role can't change vehicles." };
  const id = text(fd, "vehicleId");
  const c = checkVin(text(fd, "vin"));
  if (!c.ok) {
    return { errors: { vin: c.reason === "length" ? "A VIN has exactly 17 characters." : "Only letters and digits, never I, O or Q." }, values: valuesOf(fd) };
  }
  const supabase = await createClient();
  const { data: sameVin } = await supabase
    .from("vehicles").select("id").eq("workshop_id", active.workshopId).eq("vin", c.vin).neq("id", id).maybeSingle();
  if (sameVin) return { existingId: sameVin.id, errors: { vin: "Another vehicle in this outlet has this VIN." }, values: valuesOf(fd) };
  const { error } = await supabase.from("vehicles").update({ vin: c.vin }).eq("id", id).eq("workshop_id", active.workshopId);
  if (error) return { error: friendlyDbError(error.message), values: valuesOf(fd) };
  revalidatePath(`/vehicles/${id}`);
  return { saved: Date.now() };
}
