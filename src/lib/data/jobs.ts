// Server-side reads for the home page and the job list. Runs as the signed-in
// user, so row-level security decides what comes back: office roles see every
// job card in the outlet, technicians only the ones assigned to them (and no
// customer names). Only job cards opened in Carage count; imported OKMechanic
// history stays out of the live numbers.
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { CLOSED_STATUSES, todayRange, type OpenJob } from "@/lib/jobs/board";

type Row = {
  id: string;
  job_no: string | null;
  status: string;
  opened_at: string;
  promised_at: string | null;
  vehicles: {
    registration_no: string;
    make_text: string | null;
    model_text: string | null;
    vehicle_makes: { name: string } | null;
    vehicle_models: { name: string } | null;
  } | null;
  customers: { name: string } | null;
};

/** Every open job card in the outlet, with when it entered its current status. */
export const getOpenJobs = cache(async (workshopId: string): Promise<OpenJob[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("job_cards")
    .select(
      "id, job_no, status, opened_at, promised_at, vehicles(registration_no, make_text, model_text, vehicle_makes(name), vehicle_models(name)), customers(name)",
    )
    .eq("workshop_id", workshopId)
    .eq("source", "carage")
    .not("status", "in", `(${CLOSED_STATUSES.join(",")})`)
    .order("opened_at", { ascending: false })
    .limit(500);
  if (error) throw new Error(`Could not load job cards: ${error.message}`);
  const rows = (data ?? []) as unknown as Row[];

  // When each job entered its current status (latest status event per job).
  const since = new Map<string, string>();
  if (rows.length) {
    const { data: events } = await supabase
      .from("job_card_status_events")
      .select("job_card_id, to_status, changed_at")
      .in("job_card_id", rows.map((r) => r.id))
      .order("changed_at", { ascending: false });
    const status = new Map(rows.map((r) => [r.id, r.status]));
    for (const e of (events ?? []) as { job_card_id: string; to_status: string; changed_at: string }[]) {
      if (!since.has(e.job_card_id) && status.get(e.job_card_id) === e.to_status) since.set(e.job_card_id, e.changed_at);
    }
  }

  return rows.map((r) => {
    const v = r.vehicles;
    const vehicleName = v ? [v.vehicle_makes?.name ?? v.make_text, v.vehicle_models?.name ?? v.model_text].filter(Boolean).join(" ") || null : null;
    return {
      id: r.id,
      jobNo: r.job_no,
      status: r.status,
      openedAt: r.opened_at,
      promisedAt: r.promised_at,
      statusSince: since.get(r.id) ?? r.opened_at,
      registrationNo: v?.registration_no ?? null,
      vehicleName,
      customerName: r.customers?.name ?? null,
    };
  });
});

/** Cars checked in and delivered so far today (India time). */
export async function getTodayCounts(workshopId: string, now: Date): Promise<{ checkedIn: number; delivered: number }> {
  const supabase = await createClient();
  const start = new Date(todayRange(now).start).toISOString();
  const [checkedIn, delivered] = await Promise.all([
    supabase
      .from("job_cards")
      .select("id", { count: "exact", head: true })
      .eq("workshop_id", workshopId)
      .eq("source", "carage")
      .gte("opened_at", start),
    supabase
      .from("job_card_status_events")
      .select("id", { count: "exact", head: true })
      .eq("workshop_id", workshopId)
      .eq("to_status", "delivered")
      .gte("changed_at", start),
  ]);
  return { checkedIn: checkedIn.count ?? 0, delivered: delivered.count ?? 0 };
}
