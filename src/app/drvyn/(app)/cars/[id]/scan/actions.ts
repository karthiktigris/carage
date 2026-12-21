"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCar, requireOwner } from "@/lib/drvyn/data";
import { parseConfirmed, reviewScan, SCAN_FIELDS, SCAN_KINDS, type ScanKind, type ScanReview } from "@/lib/drvyn/scan";
import { readDocument, scanFilesFrom } from "@/lib/drvyn/scan-ai";
import { todayInIndia } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export type ScanState = { error?: string; kind?: ScanKind; review?: ScanReview };

/** Reads the uploaded photos (or a PDF). Nothing is saved here. */
export async function scanDocument(_prev: ScanState, fd: FormData): Promise<ScanState> {
  await requireOwner();
  const car = await getCar(String(fd.get("carId") ?? ""));
  if (!car) return { error: "This car is no longer in your garage." };
  const kind = String(fd.get("kind") ?? "") as ScanKind;
  if (!SCAN_KINDS.includes(kind)) return { error: "Choose what you're scanning." };
  const upload = await scanFilesFrom(fd);
  if ("error" in upload) return { kind, error: upload.error };

  const outcome = await readDocument(kind, upload.files);
  if (!outcome.ok) return { kind, error: outcome.error };

  const review = reviewScan(
    kind,
    outcome.result,
    {
      registration_no: car.registration_no,
      vin: car.vin,
      fuel_type: car.fuel_type,
      manufacture_year: car.manufacture_year,
      insurance_expiry_on: car.insurance_expiry_on,
      puc_expiry_on: car.puc_expiry_on,
      battery_fitted_on: car.battery_fitted_on,
    },
    todayInIndia(),
  );
  return { kind, review };
}

/** Saves only the values the owner ticked on the review screen. */
export async function applyScan(fd: FormData) {
  await requireOwner();
  const id = String(fd.get("carId") ?? "");
  const today = todayInIndia();
  const update: Record<string, string | number> = {};
  for (const field of SCAN_FIELDS) {
    if (fd.get(`use_${field}`) !== "on") continue;
    const value = parseConfirmed(field, String(fd.get(field) ?? ""), today);
    if (value !== null) update[field] = value;
  }
  if (Object.keys(update).length) {
    const supabase = await createClient();
    await supabase.from("owner_cars").update(update).eq("id", id);
    revalidatePath(`/drvyn/cars/${id}`);
    revalidatePath("/drvyn/garage");
  }
  redirect(`/drvyn/cars/${id}`);
}
