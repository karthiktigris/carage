// Server-side reads for the CRM pages. Runs as the signed-in user, so
// row-level security decides what comes back (office roles only).
import { createClient } from "@/lib/supabase/server";
import { lapsedRange, type LapsedBucket, type TaskKind } from "@/lib/crm/messages";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type QueueTask = {
  id: string;
  kind: TaskKind;
  dueOn: string;
  reason: string | null;
  attempts: number;
  note: string | null;
  customerId: string;
  customerName: string;
  phone: string | null;
  email: string | null;
  whatsappOptIn: boolean;
  remindersConsent: boolean | null;
  vehicleId: string | null;
  registrationNo: string | null;
  vehicleName: string | null;
  /** Service due date or renewal date the task is about. */
  aboutDate: string | null;
};

type TaskRow = {
  id: string;
  kind: TaskKind;
  due_on: string;
  reason: string | null;
  attempts: number;
  note: string | null;
  customer_id: string;
  vehicle_id: string | null;
  customers: { name: string; phone: string | null; email: string | null; whatsapp_opt_in: boolean } | null;
  vehicles: {
    registration_no: string;
    make_text: string | null;
    model_text: string | null;
    insurance_expiry_on: string | null;
    puc_expiry_on: string | null;
    vehicle_makes: { name: string } | null;
    vehicle_models: { name: string } | null;
  } | null;
};

export function vehicleName(v: { make_text?: string | null; model_text?: string | null; vehicle_makes?: { name: string } | null; vehicle_models?: { name: string } | null } | null) {
  if (!v) return null;
  return [v.vehicle_makes?.name ?? v.make_text, v.vehicle_models?.name ?? v.model_text].filter(Boolean).join(" ") || null;
}

/** Latest reminders consent per customer: true, false, or absent when never asked. */
export async function remindersConsent(supabase: Supabase, customerIds: string[]): Promise<Map<string, boolean>> {
  const out = new Map<string, boolean>();
  if (!customerIds.length) return out;
  const { data } = await supabase
    .from("customer_consents")
    .select("customer_id, granted, recorded_at")
    .eq("purpose", "reminders")
    .in("customer_id", customerIds)
    .order("recorded_at", { ascending: false });
  for (const r of (data ?? []) as { customer_id: string; granted: boolean }[]) {
    if (!out.has(r.customer_id)) out.set(r.customer_id, r.granted);
  }
  return out;
}

/**
 * Adds today's reminders to the queue (service due, after-service calls,
 * renewals). Idempotent; only the front desk can run it.
 */
export async function refreshQueue(workshopId: string): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("crm_refresh_queue", { p_workshop_id: workshopId });
  if (error) throw new Error(`Could not update the follow-up queue: ${error.message}`);
}

/** Open follow-ups due on or before `until`, oldest first. */
export async function getQueue(workshopId: string, until: string): Promise<QueueTask[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("crm_tasks")
    .select(
      "id, kind, due_on, reason, attempts, note, customer_id, vehicle_id, customers(name, phone, email, whatsapp_opt_in), vehicles(registration_no, make_text, model_text, insurance_expiry_on, puc_expiry_on, vehicle_makes(name), vehicle_models(name))",
    )
    .eq("workshop_id", workshopId)
    .eq("status", "open")
    .lte("due_on", until)
    .order("due_on")
    .order("created_at")
    .limit(300);
  if (error) throw new Error(`Could not load follow-ups: ${error.message}`);
  const rows = (data ?? []) as unknown as TaskRow[];
  const consent = await remindersConsent(supabase, [...new Set(rows.map((r) => r.customer_id))]);

  // Service due dates for the cars in the queue.
  const serviceDue = new Map<string, string | null>();
  const vehicleIds = rows.filter((r) => r.kind === "service_due" && r.vehicle_id).map((r) => r.vehicle_id!);
  if (vehicleIds.length) {
    const { data: s } = await supabase.from("crm_vehicle_status").select("vehicle_id, service_due_on").in("vehicle_id", vehicleIds);
    for (const r of (s ?? []) as { vehicle_id: string; service_due_on: string | null }[]) serviceDue.set(r.vehicle_id, r.service_due_on);
  }

  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    dueOn: r.due_on,
    reason: r.reason,
    attempts: r.attempts,
    note: r.note,
    customerId: r.customer_id,
    customerName: r.customers?.name ?? "Customer",
    phone: r.customers?.phone ?? null,
    email: r.customers?.email ?? null,
    whatsappOptIn: r.customers?.whatsapp_opt_in ?? false,
    remindersConsent: consent.has(r.customer_id) ? consent.get(r.customer_id)! : null,
    vehicleId: r.vehicle_id,
    registrationNo: r.vehicles?.registration_no ?? null,
    vehicleName: vehicleName(r.vehicles),
    aboutDate:
      r.kind === "service_due" ? (r.vehicle_id ? serviceDue.get(r.vehicle_id) ?? null : null)
      : r.kind === "insurance_renewal" ? r.vehicles?.insurance_expiry_on ?? null
      : r.kind === "puc_renewal" ? r.vehicles?.puc_expiry_on ?? null
      : null,
  }));
}

export async function countUpcoming(workshopId: string, after: string, until: string): Promise<number> {
  const supabase = await createClient();
  const { count } = await supabase
    .from("crm_tasks")
    .select("id", { count: "exact", head: true })
    .eq("workshop_id", workshopId)
    .eq("status", "open")
    .gt("due_on", after)
    .lte("due_on", until);
  return count ?? 0;
}

// ---------------------------------------------------------------------------
// Vehicle status lists (service due, renewals, lapsed)
// ---------------------------------------------------------------------------

export type VehicleStatus = {
  vehicle_id: string;
  customer_id: string | null;
  customer_name: string | null;
  phone: string | null;
  email: string | null;
  whatsapp_opt_in: boolean | null;
  reminders_consent: boolean | null;
  registration_no: string;
  make_name: string | null;
  model_name: string | null;
  crm_inactive_reason: string | null;
  visits: number;
  total_spent: number;
  amount_due: number;
  first_visit_at: string | null;
  last_visit_on: string | null;
  last_service_on: string | null;
  last_service_km: number | null;
  odometer_km: number | null;
  km_per_day: number | null;
  service_due_on: string | null;
  service_due_basis: "entered" | "km" | "months" | "months_since_visit" | null;
  insurance_expiry_on: string | null;
  puc_expiry_on: string | null;
};

const STATUS_COLUMNS =
  "vehicle_id, customer_id, customer_name, phone, email, whatsapp_opt_in, reminders_consent, registration_no, make_name, model_name, crm_inactive_reason, visits, total_spent, amount_due, first_visit_at, last_visit_on, last_service_on, last_service_km, odometer_km, km_per_day, service_due_on, service_due_basis, insurance_expiry_on, puc_expiry_on";

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Cars due for service from 60 days overdue to 30 days ahead. */
export async function getServiceDue(workshopId: string, today: string): Promise<VehicleStatus[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("crm_vehicle_status")
    .select(STATUS_COLUMNS)
    .eq("workshop_id", workshopId)
    .is("crm_inactive_reason", null)
    .not("customer_id", "is", null)
    .gte("service_due_on", addDays(today, -60))
    .lte("service_due_on", addDays(today, 30))
    .order("service_due_on")
    .limit(500);
  if (error) throw new Error(`Could not load cars due for service: ${error.message}`);
  return (data ?? []) as unknown as VehicleStatus[];
}

/** Insurance expiring in 30 days or PUC in 15. */
export async function getRenewals(workshopId: string, today: string): Promise<VehicleStatus[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("crm_vehicle_status")
    .select(STATUS_COLUMNS)
    .eq("workshop_id", workshopId)
    .is("crm_inactive_reason", null)
    .not("customer_id", "is", null)
    .or(
      `and(insurance_expiry_on.gte.${today},insurance_expiry_on.lte.${addDays(today, 30)}),and(puc_expiry_on.gte.${today},puc_expiry_on.lte.${addDays(today, 15)})`,
    )
    .limit(300);
  if (error) throw new Error(`Could not load renewals: ${error.message}`);
  return (data ?? []) as unknown as VehicleStatus[];
}

export const LAPSED_PAGE_SIZE = 50;

/** Cars whose last visit falls in the bucket, best customers first. */
export async function getLapsed(workshopId: string, bucket: LapsedBucket, today: string, page: number) {
  const supabase = await createClient();
  const range = lapsedRange(bucket, today);
  let q = supabase
    .from("crm_vehicle_status")
    .select(STATUS_COLUMNS, { count: "exact" })
    .eq("workshop_id", workshopId)
    .is("crm_inactive_reason", null)
    .not("customer_id", "is", null)
    .lt("last_visit_on", range.before);
  if (range.from) q = q.gte("last_visit_on", range.from);
  const from = page * LAPSED_PAGE_SIZE;
  const { data, count, error } = await q
    .order("total_spent", { ascending: false })
    .order("last_visit_on", { ascending: false })
    .range(from, from + LAPSED_PAGE_SIZE - 1);
  if (error) throw new Error(`Could not load lapsed customers: ${error.message}`);
  return { rows: (data ?? []) as unknown as VehicleStatus[], total: count ?? 0 };
}

export async function countLapsed(workshopId: string, bucket: LapsedBucket, today: string): Promise<number> {
  const supabase = await createClient();
  const range = lapsedRange(bucket, today);
  let q = supabase
    .from("crm_vehicle_status")
    .select("vehicle_id", { count: "exact", head: true })
    .eq("workshop_id", workshopId)
    .is("crm_inactive_reason", null)
    .not("customer_id", "is", null)
    .lt("last_visit_on", range.before);
  if (range.from) q = q.gte("last_visit_on", range.from);
  const { count } = await q;
  return count ?? 0;
}

/** Open tasks for these cars, so lists can show "In queue". */
export async function openTaskVehicleIds(workshopId: string, vehicleIds: string[]): Promise<Set<string>> {
  if (!vehicleIds.length) return new Set();
  const supabase = await createClient();
  const { data } = await supabase
    .from("crm_tasks")
    .select("vehicle_id")
    .eq("workshop_id", workshopId)
    .eq("status", "open")
    .in("vehicle_id", vehicleIds);
  return new Set(((data ?? []) as { vehicle_id: string | null }[]).map((r) => r.vehicle_id!).filter(Boolean));
}

// ---------------------------------------------------------------------------
// Customer profile
// ---------------------------------------------------------------------------

export type Visit = {
  id: string;
  job_no: string | null;
  opened_at: string;
  status: string;
  odometer_km: number | null;
  total_amount: number;
  due_amount: number;
  source: string;
  vehicles: { registration_no: string } | null;
  job_card_lines: { description: string; line_type: string }[];
};

export type Interaction = {
  id: string;
  channel: string;
  outcome: string | null;
  rating: number | null;
  note: string | null;
  created_at: string;
  vehicles: { registration_no: string } | null;
};

export type CustomerTask = { id: string; kind: TaskKind; due_on: string; reason: string | null; status: string; outcome: string | null };

export type Consent = { purpose: string; granted: boolean; channel: string; recorded_at: string };

export async function getCustomerCrm(workshopId: string, customerId: string) {
  const supabase = await createClient();
  const [status, visits, interactions, tasks, consents] = await Promise.all([
    supabase.from("crm_vehicle_status").select(STATUS_COLUMNS).eq("workshop_id", workshopId).eq("customer_id", customerId),
    supabase
      .from("job_cards")
      .select("id, job_no, opened_at, status, odometer_km, total_amount, due_amount, source, vehicles(registration_no), job_card_lines(description, line_type)")
      .eq("workshop_id", workshopId)
      .eq("customer_id", customerId)
      .neq("status", "cancelled")
      .order("opened_at", { ascending: false })
      .limit(50),
    supabase
      .from("customer_interactions")
      .select("id, channel, outcome, rating, note, created_at, vehicles(registration_no)")
      .eq("workshop_id", workshopId)
      .eq("customer_id", customerId)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("crm_tasks")
      .select("id, kind, due_on, reason, status, outcome")
      .eq("workshop_id", workshopId)
      .eq("customer_id", customerId)
      .eq("status", "open")
      .order("due_on"),
    supabase
      .from("customer_consents")
      .select("purpose, granted, channel, recorded_at")
      .eq("workshop_id", workshopId)
      .eq("customer_id", customerId)
      .order("recorded_at", { ascending: false }),
  ]);
  const latestConsent = new Map<string, Consent>();
  for (const c of (consents.data ?? []) as Consent[]) if (!latestConsent.has(c.purpose)) latestConsent.set(c.purpose, c);
  return {
    vehicles: (status.data ?? []) as unknown as VehicleStatus[],
    visits: (visits.data ?? []) as unknown as Visit[],
    interactions: (interactions.data ?? []) as unknown as Interaction[],
    tasks: (tasks.data ?? []) as unknown as CustomerTask[],
    consents: latestConsent,
  };
}
