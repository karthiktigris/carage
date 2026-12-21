"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwner } from "@/lib/drvyn/data";
import { prefillNewCar } from "@/lib/drvyn/scan";
import { readDocument, scanFilesFrom } from "@/lib/drvyn/scan-ai";
import { todayInIndia } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { isStandardRegistration, normalizeRegistration } from "@/lib/vehicle/registration";
import { checkVin } from "@/lib/vehicle/vin";

export type CarFormState = { errors?: Record<string, string>; error?: string; values?: Record<string, string> };

const FUELS = ["petrol", "diesel", "cng", "lpg", "electric", "hybrid", "other"];
const TRANSMISSIONS = ["manual", "automatic", "amt", "cvt", "dct", "other"];

const text = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();
const dateOrNull = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

function valuesOf(fd: FormData) {
  const values: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string" && !k.startsWith("$")) values[k] = v;
  return values;
}

/** Reads the fields an owner can set. `identity` = only what a workshop-linked car lets them change. */
function readCarFields(fd: FormData, linked: boolean) {
  const errors: Record<string, string> = {};
  const fields: Record<string, unknown> = {};

  if (!linked) {
    const plate = normalizeRegistration(text(fd, "plate"));
    if (!plate) errors.plate = "Enter the number plate.";
    else if (!isStandardRegistration(plate)) errors.plate = "That isn't an Indian plate format, like TN 37 BC 9453.";
    fields.registration_no = plate;
    fields.make_id = text(fd, "makeId") || null;
    fields.model_text = text(fd, "model") || null;
  }

  const vinRaw = text(fd, "vin");
  if (vinRaw) {
    const c = checkVin(vinRaw);
    if (!c.ok) errors.vin = c.reason === "length" ? "A VIN has exactly 17 characters." : "Only letters and digits, never I, O or Q.";
    else fields.vin = c.vin;
  } else if (!linked) {
    fields.vin = null;
  }

  const fuel = text(fd, "fuel");
  if (fuel) fields.fuel_type = FUELS.includes(fuel) ? fuel : null;
  const transmission = text(fd, "transmission");
  if (transmission) fields.transmission = TRANSMISSIONS.includes(transmission) ? transmission : null;

  const yearRaw = text(fd, "year");
  if (yearRaw) {
    const year = Number(yearRaw);
    if (!Number.isInteger(year) || year < 1950 || year > new Date().getFullYear() + 1) errors.year = "Enter a year like 2019.";
    else fields.manufacture_year = year;
  }

  const kmRaw = text(fd, "odometer").replace(/[,\s]/g, "");
  if (kmRaw) {
    const km = Number(kmRaw);
    if (!Number.isInteger(km) || km < 0 || km > 2_000_000) errors.odometer = "Enter the reading in whole kilometres.";
    else {
      fields.odometer_km = km;
      fields.odometer_recorded_on = todayInIndia();
    }
  }

  for (const [key, column] of [["insuranceExpiry", "insurance_expiry_on"], ["pucExpiry", "puc_expiry_on"], ["batteryFitted", "battery_fitted_on"]] as const) {
    const v = text(fd, key);
    if (v) fields[column] = dateOrNull(v);
    else if (fd.has(key)) fields[column] = null;
  }
  return { errors, fields };
}

export async function addCar(_prev: CarFormState, fd: FormData): Promise<CarFormState> {
  const user = await requireOwner();
  const values = valuesOf(fd);
  const { errors, fields } = readCarFields(fd, false);
  if (Object.keys(errors).length) return { errors, values };
  const supabase = await createClient();
  const { data, error } = await supabase.from("owner_cars").insert({ ...fields, user_id: user.id }).select("id").single();
  if (error) return { values, error: error.message };
  revalidatePath("/drvyn/garage");
  redirect(`/drvyn/cars/${data.id}`);
}

export async function updateCar(_prev: CarFormState, fd: FormData): Promise<CarFormState> {
  await requireOwner();
  const id = text(fd, "carId");
  const values = valuesOf(fd);
  const supabase = await createClient();
  const { data: car } = await supabase.from("owner_cars").select("identity_id, odometer_km").eq("id", id).maybeSingle();
  if (!car) return { error: "This car is no longer in your garage." };
  const { errors, fields } = readCarFields(fd, !!car.identity_id);
  if (Object.keys(errors).length) return { errors, values };
  const { error } = await supabase.from("owner_cars").update(fields).eq("id", id);
  if (error) return { values, error: error.message };
  revalidatePath(`/drvyn/cars/${id}`);
  revalidatePath("/drvyn/garage");
  redirect(`/drvyn/cars/${id}`);
}

export async function markSold(fd: FormData) {
  await requireOwner();
  const id = text(fd, "carId");
  const supabase = await createClient();
  await supabase.from("owner_cars").update({ sold_on: todayInIndia() }).eq("id", id);
  revalidatePath("/drvyn/garage");
  redirect("/drvyn/garage");
}

export type PrefillState = { error?: string; values?: Record<string, string>; filled?: string[]; warnings?: string[]; at?: number };

/** Reads an RC or policy photo to fill in the "Add your car" form. Nothing is saved here. */
export async function scanNewCar(_prev: PrefillState, fd: FormData): Promise<PrefillState> {
  await requireOwner();
  const upload = await scanFilesFrom(fd);
  if ("error" in upload) return { error: upload.error };
  const outcome = await readDocument(null, upload.files);
  if (!outcome.ok) return { error: outcome.error };
  const supabase = await createClient();
  const { data: makes } = await supabase.from("vehicle_makes").select("id, name");
  const prefill = prefillNewCar(outcome.result, makes ?? [], todayInIndia());
  if (prefill.filled.length === 0) return { error: "We couldn't read any car details from that. Try a clearer photo of the RC or policy, or type them in." };
  return { ...prefill, at: Date.now() };
}
