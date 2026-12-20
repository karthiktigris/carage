// Server-side reads for the DRVYN owner app. Owners never read workshop
// tables directly: their own cars come from owner_cars (row-level security),
// and workshop facts and history come from the owner_* database functions,
// which return only what the signed-in owner may see.
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { GarageCar, HistoryVisit, OwnerCar, WorkshopFacts } from "./car";

export * from "./car";

const CAR_COLUMNS =
  "id, identity_id, registration_no, vin, make_id, model_id, variant_id, make_text, model_text, fuel_type, transmission, manufacture_year, odometer_km, odometer_recorded_on, insurance_expiry_on, puc_expiry_on, battery_fitted_on, sold_on, created_at, vehicle_makes(name), vehicle_models(name), vehicle_variants(name)";

/** The signed-in owner, or a redirect to the DRVYN sign-in page. */
export const requireOwner = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect("/drvyn");
  return data.user;
});

export const getGarage = cache(async (): Promise<GarageCar[]> => {
  await requireOwner();
  const supabase = await createClient();
  const [{ data: cars, error }, { data: facts, error: factsError }] = await Promise.all([
    supabase.from("owner_cars").select(CAR_COLUMNS).is("sold_on", null).order("created_at"),
    supabase.rpc("owner_garage"),
  ]);
  if (error) throw new Error(`Could not load your garage: ${error.message}`);
  if (factsError) throw new Error(`Could not load workshop records: ${factsError.message}`);
  const byCar = new Map<string, WorkshopFacts>();
  for (const f of (facts ?? []) as WorkshopFacts[]) byCar.set(f.car_id, f);
  return ((cars ?? []) as unknown as OwnerCar[]).map((c) => ({ ...c, facts: byCar.get(c.id) ?? null }));
});

export const getCar = cache(async (id: string): Promise<GarageCar | null> => {
  await requireOwner();
  const supabase = await createClient();
  const { data, error } = await supabase.from("owner_cars").select(CAR_COLUMNS).eq("id", id).maybeSingle();
  if (error) {
    if (error.code === "22P02") return null;
    throw new Error(error.message);
  }
  if (!data) return null;
  const car = data as unknown as OwnerCar;
  let facts: WorkshopFacts | null = null;
  if (car.identity_id) {
    const { data: f } = await supabase.rpc("owner_garage");
    facts = ((f ?? []) as WorkshopFacts[]).find((x) => x.car_id === car.id) ?? null;
  }
  return { ...car, facts };
});

export const getHistory = cache(async (carId: string): Promise<HistoryVisit[]> => {
  await requireOwner();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("owner_car_history", { p_car: carId });
  if (error) throw new Error(`Could not load the service history: ${error.message}`);
  return ((data ?? []) as HistoryVisit[]).map((v) => ({
    ...v,
    total_amount: v.total_amount == null ? null : Number(v.total_amount),
  }));
});
