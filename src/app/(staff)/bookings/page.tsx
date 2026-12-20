import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Icon } from "@/components/icons";
import { requireActiveOutlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { makeModel } from "@/lib/data/vehicles";
import { daysUntil, formatDate, formatDateTime, formatPhone, formatPlate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { decideBooking } from "./actions";

export const metadata: Metadata = { title: "Bookings · Carage" };

type Row = {
  id: string; vehicle_id: string; jobs: string[]; drop_off_on: string; notes: string | null; status: string;
  staff_note: string | null; created_at: string; job_card_id: string | null;
  vehicles: { registration_no: string; make_text: string | null; model_text: string | null; vehicle_makes: { name: string } | null; vehicle_models: { name: string } | null } | null;
  customers: { name: string; phone: string | null } | null;
};

const STATUS: Record<string, { label: string; className: string }> = {
  requested: { label: "New request", className: "bg-amber-100 text-amber-900" },
  confirmed: { label: "Confirmed", className: "bg-green-100 text-green-800" },
  declined: { label: "Declined", className: "bg-red-100 text-red-800" },
  cancelled: { label: "Cancelled by owner", className: "bg-slate-100 text-slate-600" },
  checked_in: { label: "Checked in", className: "bg-primary-soft text-navy" },
};

/** Service requests from owners in the DRVYN app. */
export default async function BookingsPage() {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "customers.read")) redirect("/dashboard");
  const canDecide = can(active.role, "jobs.write");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("service_bookings")
    .select("id, vehicle_id, jobs, drop_off_on, notes, status, staff_note, created_at, job_card_id, vehicles(registration_no, make_text, model_text, vehicle_makes(name), vehicle_models(name)), customers(name, phone)")
    .eq("workshop_id", active.workshopId)
    .order("drop_off_on")
    .limit(200);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Row[];
  const open = rows.filter((r) => r.status === "requested" || r.status === "confirmed");
  const done = rows.filter((r) => !open.includes(r)).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 15);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[28px] leading-tight font-semibold">Bookings</h1>
        <p className="text-muted">Service requests customers sent from the DRVYN app. Confirm the day, then check the car in from here when it arrives.</p>
      </div>

      {open.length === 0 && <p className="card p-5 text-muted">No open requests.</p>}
      <ul className="flex flex-col gap-3">
        {open.map((b) => {
          const days = daysUntil(b.drop_off_on);
          return (
            <li key={b.id} className="card flex flex-col gap-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-lg font-semibold">
                    {formatDate(b.drop_off_on)}
                    <span className="ml-2 text-sm font-normal text-muted">{days === 0 ? "today" : days === 1 ? "tomorrow" : days < 0 ? `${-days} days ago` : `in ${days} days`}</span>
                  </p>
                  <p className="text-ink-soft">
                    <span className="num font-semibold">{b.vehicles ? formatPlate(b.vehicles.registration_no) : ""}</span>
                    {b.vehicles && ` · ${makeModel(b.vehicles)}`}
                  </p>
                  <p className="text-sm text-muted">
                    {b.customers?.name}
                    {b.customers?.phone && <> · <a href={`tel:+91${b.customers.phone}`} className="num underline">{formatPhone(b.customers.phone)}</a></>}
                    {" · "}asked {formatDateTime(b.created_at)}
                  </p>
                </div>
                <span className={`chip ${STATUS[b.status].className}`}>{STATUS[b.status].label}</span>
              </div>
              {b.jobs.length > 0 && (
                <ul className="flex flex-wrap gap-1.5">
                  {b.jobs.map((j) => <li key={j} className="chip bg-canvas text-ink-soft ring-1 ring-line">{j}</li>)}
                </ul>
              )}
              {b.notes && <p className="text-sm">&ldquo;{b.notes}&rdquo;</p>}
              {canDecide && (
                <div className="flex flex-wrap items-end gap-2">
                  {b.status === "confirmed" && (
                    <Link href={`/vehicles/${b.vehicle_id}/check-in?booking=${b.id}`} className="btn-primary btn-sm">
                      <Icon name="checkIn" size={18} />
                      Check in
                    </Link>
                  )}
                  {b.status === "requested" && (
                    <form action={decideBooking} className="flex flex-1 flex-wrap items-end gap-2">
                      <input type="hidden" name="id" value={b.id} />
                      <label className="label min-w-48 flex-1">
                        Note for the customer, optional
                        <input name="note" maxLength={500} placeholder="Please come before 10 am" className="field" />
                      </label>
                      <button name="decision" value="confirm" className="btn-primary btn-sm">Confirm</button>
                      <button name="decision" value="decline" className="btn-secondary btn-sm">Decline</button>
                    </form>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {done.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-xl font-semibold">Earlier</h2>
          <ul className="card divide-y divide-line">
            {done.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <span>
                  {formatDate(b.drop_off_on)} · <span className="num">{b.vehicles ? formatPlate(b.vehicles.registration_no) : ""}</span> · {b.customers?.name}
                </span>
                <span className="flex items-center gap-2">
                  {b.job_card_id && <Link href={`/jobs/${b.job_card_id}`} className="btn-link">Job card</Link>}
                  <span className={`chip ${STATUS[b.status].className}`}>{STATUS[b.status].label}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
