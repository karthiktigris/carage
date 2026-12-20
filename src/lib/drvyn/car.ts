// Owner app types and pure helpers (no server imports, so tests can load them).

export type OwnerCar = {
  id: string;
  identity_id: string | null;
  registration_no: string;
  vin: string | null;
  make_id: string | null;
  model_id: string | null;
  variant_id: string | null;
  make_text: string | null;
  model_text: string | null;
  fuel_type: string | null;
  transmission: string | null;
  manufacture_year: number | null;
  odometer_km: number | null;
  odometer_recorded_on: string | null;
  insurance_expiry_on: string | null;
  puc_expiry_on: string | null;
  battery_fitted_on: string | null;
  sold_on: string | null;
  created_at: string;
  vehicle_makes: { name: string } | null;
  vehicle_models: { name: string } | null;
  vehicle_variants: { name: string } | null;
};

export type WorkshopFacts = {
  car_id: string;
  workshop_odometer_km: number | null;
  workshop_odometer_on: string | null;
  next_service_due_on: string | null;
  insurance_expiry_on: string | null;
  puc_expiry_on: string | null;
  visits: number;
  last_visit_on: string | null;
  workshops: { id: string; name: string; vehicle_id: string }[];
};

export type GarageCar = OwnerCar & { facts: WorkshopFacts | null };

export type HistoryVisit = {
  job_id: string;
  opened_at: string;
  workshop_name: string;
  job_no: string | null;
  odometer_km: number | null;
  department: string;
  status: string;
  customer_remark: string | null;
  total_amount: number | null;
  own_visit: boolean;
  labour: string[];
  parts: string[];
};

export function carName(c: Pick<OwnerCar, "vehicle_makes" | "vehicle_models" | "make_text" | "model_text">): string {
  const make = c.vehicle_makes?.name ?? c.make_text ?? "";
  const model = c.vehicle_models?.name ?? c.model_text ?? "";
  return [make, model].filter(Boolean).join(" ") || "Your car";
}

/** The freshest odometer reading: the owner's own or the workshop's, whichever is later. */
export function bestOdometer(car: OwnerCar, facts: WorkshopFacts | null): { km: number | null; on: string | null } {
  const own = { km: car.odometer_km, on: car.odometer_recorded_on };
  const ws = { km: facts?.workshop_odometer_km ?? null, on: facts?.workshop_odometer_on ?? null };
  if (own.km == null) return ws;
  if (ws.km == null) return own;
  return (ws.on ?? "") > (own.on ?? "") || ws.km > own.km ? ws : own;
}

/** Later of the owner's own date and the workshop's. */
export function laterDate(a: string | null | undefined, b: string | null | undefined): string | null {
  if (!a) return b ?? null;
  if (!b) return a;
  return a > b ? a : b;
}

/** A path inside the owner app to go to after sign-in; anything else falls back to the garage. */
export function safeNext(next: string | null | undefined): string {
  return next && /^\/drvyn(\/[A-Za-z0-9/_-]*)?$/.test(next) ? next : "/drvyn/garage";
}
