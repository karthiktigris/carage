// Server-side reads for the DRVYN owner app. Owners never read workshop
// tables directly: their own cars come from owner_cars (row-level security),
// and workshop facts and history come from the owner_* database functions,
// which return only what the signed-in owner may see.
import { cache } from "react";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { bestOdometer, laterDate, type GarageCar, type HistoryVisit, type OwnerCar, type WorkshopFacts } from "./car";
import type { Expense, FuelLog } from "./costs";
import { buildPlan, type Insight, type PlanItem, type ScheduleItem } from "./plan";
import { dateReminders, planReminders, type Reminder } from "./reminders";

export * from "./car";

const CAR_COLUMNS =
  "id, identity_id, registration_no, vin, make_id, model_id, variant_id, make_text, model_text, fuel_type, transmission, manufacture_year, odometer_km, odometer_recorded_on, insurance_expiry_on, puc_expiry_on, battery_fitted_on, sold_on, created_at, vehicle_makes(name), vehicle_models(name), vehicle_variants(name)";

/** The signed-in owner, or a redirect to the DRVYN sign-in page. */
export const requireOwner = cache(async () => {
  // Owner pages are per-request; the auth client reads the clock.
  await io();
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

export const getSchedule = cache(async (): Promise<ScheduleItem[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("service_schedule_items")
    .select("item_key, title, make_id, model_id, fuel_type, interval_km, interval_months, match_pattern, why, source, sort");
  if (error) throw new Error(`Could not load service schedules: ${error.message}`);
  return (data ?? []) as ScheduleItem[];
});

/** History, schedule and network figures for one car, turned into its plan. */
export const getCarPlan = cache(async (car: GarageCar) => {
  const supabase = await createClient();
  const [history, schedule, { data: insights }] = await Promise.all([
    car.identity_id ? getHistory(car.id) : Promise.resolve([] as HistoryVisit[]),
    getSchedule(),
    supabase.rpc("owner_car_insights", { p_car: car.id }),
  ]);
  const odo = bestOdometer(car, car.facts);
  const plan = buildPlan(car, schedule, history, odo.km, (insights ?? []) as Insight[]);
  return { history, plan, odometerKm: odo.km };
});

/** Everything coming up for a car: dates and service plan items, most urgent first. */
export function carReminders(car: GarageCar, plan: PlanItem[]): Reminder[] {
  const dates = dateReminders({
    nextServiceDueOn: car.facts?.next_service_due_on ?? null,
    insuranceExpiryOn: laterDate(car.insurance_expiry_on, car.facts?.insurance_expiry_on),
    pucExpiryOn: laterDate(car.puc_expiry_on, car.facts?.puc_expiry_on),
    batteryFittedOn: car.battery_fitted_on,
  }).filter((r) => !(r.kind === "battery" && plan.some((p) => p.key === "battery")));
  return [...dates, ...planReminders(plan)].sort((a, b) => a.rank - b.rank);
}

export const getCosts = cache(async (carId: string): Promise<{ fuel: FuelLog[]; expenses: Expense[] }> => {
  await requireOwner();
  const supabase = await createClient();
  const [{ data: fuel, error: e1 }, { data: expenses, error: e2 }] = await Promise.all([
    supabase.from("owner_fuel_logs").select("id, filled_on, odometer_km, quantity, unit, amount, full_tank, charger, note").eq("car_id", carId).order("filled_on", { ascending: false }),
    supabase.from("owner_expenses").select("id, spent_on, category, amount, odometer_km, note").eq("car_id", carId).order("spent_on", { ascending: false }),
  ]);
  if (e1 || e2) throw new Error(`Could not load your costs: ${(e1 ?? e2)!.message}`);
  return {
    fuel: (fuel ?? []).map((f) => ({ ...f, quantity: Number(f.quantity), amount: Number(f.amount) })) as FuelLog[],
    expenses: (expenses ?? []).map((e) => ({ ...e, amount: Number(e.amount) })) as Expense[],
  };
});
