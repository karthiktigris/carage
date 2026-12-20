// Server-side reads for the lookup, vehicle and customer screens. Every query
// runs as the signed-in user, so row-level security decides what comes back;
// the workshop filters here only keep other outlets' rows (network history)
// out of lists that should show this outlet's books.
import { createClient } from "@/lib/supabase/server";
import { parseLookupQuery } from "@/lib/vehicle/search";

export type VehicleRow = {
  id: string;
  workshop_id: string;
  customer_id: string | null;
  identity_id: string | null;
  registration_no: string;
  vin: string | null;
  vin_status: "pending" | "captured" | "verified";
  make_id: string | null;
  model_id: string | null;
  make_text: string | null;
  model_text: string | null;
  fuel_type: string | null;
  transmission: string | null;
  manufacture_year: number | null;
  colour: string | null;
  odometer_km: number | null;
  odometer_recorded_on: string | null;
  next_service_due_on: string | null;
  insurance_expiry_on: string | null;
  puc_expiry_on: string | null;
  needs_review: boolean;
  vehicle_makes: { name: string } | null;
  vehicle_models: { name: string } | null;
  customers: { id: string; name: string; phone: string | null } | null;
};

export const VEHICLE_COLUMNS =
  "id, workshop_id, customer_id, identity_id, registration_no, vin, vin_status, make_id, model_id, make_text, model_text, fuel_type, transmission, manufacture_year, colour, odometer_km, odometer_recorded_on, next_service_due_on, insurance_expiry_on, puc_expiry_on, needs_review, vehicle_makes(name), vehicle_models(name), customers(id, name, phone)";

export function makeModel(v: Pick<VehicleRow, "vehicle_makes" | "vehicle_models" | "make_text" | "model_text">): string {
  const make = v.vehicle_makes?.name ?? v.make_text ?? "";
  const model = v.vehicle_models?.name ?? v.model_text ?? "";
  return [make, model].filter(Boolean).join(" ") || "Make and model not recorded";
}

export type CustomerHit = { id: string; name: string; phone: string | null; phone_raw: string | null };

export async function lookup(workshopId: string, input: string) {
  const q = parseLookupQuery(input);
  const supabase = await createClient();

  let customers: CustomerHit[] = [];
  if (q.phone || q.name) {
    const ors: string[] = [];
    if (q.phone) ors.push(`phone.like.*${q.phone}*`, `phone_raw.like.*${q.phone}*`);
    if (q.name) ors.push(`name.ilike.*${q.name}*`, `company_name.ilike.*${q.name}*`);
    const { data, error } = await supabase
      .from("customers")
      .select("id, name, phone, phone_raw")
      .eq("workshop_id", workshopId)
      .or(ors.join(","))
      .order("name")
      .limit(40);
    if (error) throw new Error(error.message);
    customers = data ?? [];
  }

  const vehicleOrs: string[] = [];
  if (q.plate) vehicleOrs.push(`registration_no.like.*${q.plate}*`);
  if (q.vin) vehicleOrs.push(`vin.like.*${q.vin}*`);
  if (customers.length) vehicleOrs.push(`customer_id.in.(${customers.map((c) => c.id).join(",")})`);

  let vehicles: VehicleRow[] = [];
  if (vehicleOrs.length) {
    const { data, error } = await supabase
      .from("vehicles")
      .select(VEHICLE_COLUMNS)
      .eq("workshop_id", workshopId)
      .or(vehicleOrs.join(","))
      .order("registration_no")
      .limit(40);
    if (error) throw new Error(error.message);
    vehicles = (data ?? []) as unknown as VehicleRow[];
  }

  // Customers who matched but have no vehicle in the list.
  const shown = new Set(vehicles.map((v) => v.customer_id));
  const customersWithoutVehicles = customers.filter((c) => !shown.has(c.id));
  return { query: q, vehicles, customers: customersWithoutVehicles };
}

export async function getVehicle(id: string): Promise<VehicleRow | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("vehicles").select(VEHICLE_COLUMNS).eq("id", id).maybeSingle();
  if (error) {
    if (error.code === "22P02") return null; // not a uuid
    throw new Error(error.message);
  }
  return data as unknown as VehicleRow | null;
}

export type HistoryLine = { description: string; line_type: "labour" | "part"; qty: number | null };
export type HistoryJob = {
  id: string;
  workshop_id: string;
  job_no: string | null;
  opened_at: string;
  status: string;
  odometer_km: number | null;
  department: string;
  customer_remark: string | null;
  total_amount: number;
  source: string;
  job_card_lines: HistoryLine[];
  outletName: string;
  ownOutlet: boolean;
};

/**
 * Service history of the car across every outlet of the network that has it
 * on its books (the master vehicle record). Amounts are only returned for the
 * active outlet's own job cards.
 */
export async function getServiceHistory(vehicle: VehicleRow, activeWorkshopId: string): Promise<HistoryJob[]> {
  const supabase = await createClient();
  let vehicleIds = [vehicle.id];
  if (vehicle.identity_id) {
    const { data } = await supabase.from("vehicles").select("id").eq("identity_id", vehicle.identity_id);
    vehicleIds = Array.from(new Set([vehicle.id, ...(data ?? []).map((r) => r.id as string)]));
  }
  const { data, error } = await supabase
    .from("job_cards")
    .select("id, workshop_id, job_no, opened_at, status, odometer_km, department, customer_remark, total_amount, source, job_card_lines(description, line_type, qty)")
    .in("vehicle_id", vehicleIds)
    .order("opened_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  const jobs = data ?? [];

  const workshopIds = Array.from(new Set(jobs.map((j) => j.workshop_id as string)));
  const names = new Map<string, string>();
  if (workshopIds.length) {
    const { data: ws } = await supabase.from("workshops").select("id, name").in("id", workshopIds);
    for (const w of ws ?? []) names.set(w.id as string, w.name as string);
  }

  return jobs.map((j) => {
    const own = j.workshop_id === activeWorkshopId;
    return {
      ...(j as unknown as Omit<HistoryJob, "outletName" | "ownOutlet">),
      total_amount: own ? Number(j.total_amount) : 0,
      outletName: names.get(j.workshop_id as string) ?? "Another outlet in your network",
      ownOutlet: own,
    };
  });
}
