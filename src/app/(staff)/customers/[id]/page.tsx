import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { io } from "next/cache";
import { Icon } from "@/components/icons";
import { JobStatusChip } from "@/components/status-chip";
import { requireActiveOutlet, type Outlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { CHANNEL_LABELS, dueLabel, isChannel, isOutcome, OUTCOME_LABELS, sinceLabel, TASK_KIND_LABELS } from "@/lib/crm/messages";
import { getCustomerCrm } from "@/lib/data/crm";
import { VEHICLE_COLUMNS, type VehicleRow } from "@/lib/data/vehicles";
import { daysUntil, formatDate, formatDateTime, formatKm, formatPhone, formatPlate, formatRupees, todayInIndia } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { NewFollowUpForm } from "../../follow-ups/add-follow-up";
import { VehicleCard } from "../../vehicles/vehicle-card";
import { ConsentRow, NotesForm, VehicleActiveForm } from "./crm-forms";
import { DrvynInvite } from "./drvyn-invite";

export const metadata: Metadata = { title: "Customer · Carage" };

type Props = { params: Promise<{ id: string }> };

export default function CustomerPage({ params }: Props) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Customer params={params} />
    </Suspense>
  );
}

async function Customer({ params }: Props) {
  const { id } = await params;
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "customers.read")) redirect("/dashboard");
  const supabase = await createClient();
  const { data: c, error } = await supabase
    .from("customers")
    .select("id, name, company_name, customer_type, phone, phone_raw, email, address, gstin, whatsapp_opt_in, notes, created_at")
    .eq("id", id)
    .eq("workshop_id", active.workshopId)
    .maybeSingle();
  if (error && error.code !== "22P02") throw new Error(error.message);
  if (!c) notFound();

  const [{ data: vehicles }, { count: drvynLinks }] = await Promise.all([
    supabase.from("vehicles").select(VEHICLE_COLUMNS).eq("workshop_id", active.workshopId).eq("customer_id", id).order("registration_no"),
    supabase.from("owner_links").select("id", { count: "exact", head: true }).eq("customer_id", id),
  ]);
  const canAdd = can(active.role, "vehicles.write");
  const rows = (vehicles ?? []) as unknown as VehicleRow[];

  return (
    <div className="flex flex-col gap-6">
      <Link href="/vehicles" className="btn-link -ml-2 self-start text-muted">
        <Icon name="arrowLeft" size={18} />
        Search
      </Link>
      <section className="flex flex-col gap-2">
        <h1 className="text-[28px] leading-tight font-semibold">{c.name}</h1>
        {c.company_name && <p className="text-ink-soft">{c.company_name}</p>}
        <p className="text-sm text-muted">
          Customer since {formatDate(c.created_at)}
          {c.whatsapp_opt_in && " · WhatsApp updates on"}
        </p>
        <div className="mt-1 flex flex-wrap gap-2">
          {c.phone ? (
            <a href={`tel:+91${c.phone}`} className="btn-secondary btn-sm">
              <Icon name="phone" size={18} />
              <span className="num">{formatPhone(c.phone)}</span>
            </a>
          ) : (
            c.phone_raw && <span className="chip bg-amber-100 text-amber-800">Number to check: <span className="num">{c.phone_raw}</span></span>
          )}
        </div>
      </section>

      <Suspense fallback={<section className="card p-5 text-muted">Loading history…</section>}>
        <Relationship outlet={active} customerId={c.id} notes={c.notes} vehicles={rows} />
      </Suspense>

      {(c.email || c.address || c.gstin) && (
        <section className="card p-5">
          <dl className="grid gap-3 sm:grid-cols-3">
            {c.email && (<div><dt className="text-sm text-muted">Email</dt><dd className="break-all">{c.email}</dd></div>)}
            {c.address && (<div><dt className="text-sm text-muted">Address</dt><dd>{c.address}</dd></div>)}
            {c.gstin && (<div><dt className="text-sm text-muted">GSTIN</dt><dd className="num">{c.gstin}</dd></div>)}
          </dl>
        </section>
      )}

      {can(active.role, "customers.write") && (
        <DrvynInvite customerId={c.id} phone={c.phone} firstName={c.name.split(" ")[0]} linked={(drvynLinks ?? 0) > 0} />
      )}

      {can(active.role, "customers.write") && (
        <DrvynInvite customerId={c.id} phone={c.phone} firstName={c.name.split(" ")[0]} linked={(drvynLinks ?? 0) > 0} />
      )}

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">Vehicles</h2>
          {canAdd && c.phone && (
            <Link href={`/vehicles/new?phone=${c.phone}`} className="btn-secondary btn-sm">
              <Icon name="plus" size={18} />
              Add vehicle
            </Link>
          )}
        </div>
        {rows.length ? (
          <ul className="flex flex-col gap-2">
            {rows.map((v) => (
              <li key={v.id}><VehicleCard vehicle={v} showOwner={false} /></li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">No vehicles on file for this customer.</p>
        )}
      </section>
    </div>
  );
}

/** Spend, service status per car, follow-ups, consent, notes, visits and contact log. */
async function Relationship({ outlet, customerId, notes, vehicles }: { outlet: Outlet; customerId: string; notes: string | null; vehicles: VehicleRow[] }) {
  await io();
  const today = todayInIndia();
  const crm = await getCustomerCrm(outlet.workshopId, customerId);
  const canWrite = can(outlet.role, "customers.write");
  const spent = crm.visits.reduce((s, v) => s + Number(v.total_amount), 0);
  const due = crm.visits.reduce((s, v) => s + Math.max(0, Number(v.due_amount)), 0);
  const last = crm.visits[0]?.opened_at ?? null;
  const reminders = crm.consents.get("reminders");
  const marketing = crm.consents.get("marketing");

  return (
    <>
      <section aria-label="Summary">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Visits" value={String(crm.visits.length)} />
          <Stat label="Total spent" value={formatRupees(spent)} />
          <Stat label="Due" value={formatRupees(due)} tone={due > 0 ? "text-danger-ink" : undefined} />
          <Stat label="Last visit" value={last ? formatDate(last) : "None"} hint={last ? sinceLabel(todayInIndia(new Date(last)), today) : undefined} />
        </dl>
      </section>

      {crm.vehicles.length > 0 && (
        <section className="card flex flex-col p-5" aria-labelledby="due-heading">
          <h2 id="due-heading" className="mb-2 text-lg font-semibold">Next service</h2>
          <ul className="divide-y divide-line">
            {crm.vehicles.map((v) => {
              const days = v.service_due_on ? daysUntil(v.service_due_on) : null;
              return (
                <li key={v.vehicle_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="flex flex-col">
                    <span className="num font-semibold">{formatPlate(v.registration_no)}</span>
                    <span className="text-sm text-muted">
                      {[
                        v.last_service_on ? `Last service ${formatDate(v.last_service_on)}${v.last_service_km ? ` at ${formatKm(v.last_service_km)}` : ""}` : null,
                        v.km_per_day ? `about ${formatKm(Math.round(v.km_per_day * 30))} a month` : null,
                      ].filter(Boolean).join(" · ") || "No service on record"}
                    </span>
                    {days != null && !v.crm_inactive_reason && (
                      <span className={`text-sm font-medium ${days < 0 ? "text-danger-ink" : "text-ink-soft"}`}>
                        {dueLabel(days)} ({formatDate(v.service_due_on)})
                      </span>
                    )}
                    {v.insurance_expiry_on && <span className="text-sm text-muted">Insurance till {formatDate(v.insurance_expiry_on)}</span>}
                  </div>
                  {canWrite && <VehicleActiveForm customerId={customerId} vehicleId={v.vehicle_id} reason={v.crm_inactive_reason} />}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="card flex flex-col gap-3 p-5" aria-labelledby="followups-heading">
        <h2 id="followups-heading" className="text-lg font-semibold">Follow-ups</h2>
        {crm.tasks.length ? (
          <ul className="divide-y divide-line">
            {crm.tasks.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <span className="font-medium">{TASK_KIND_LABELS[t.kind]}</span>
                  {t.reason && <span className="text-sm text-muted"> · {t.reason}</span>}
                </span>
                <span className="text-sm text-ink-soft">{daysUntil(t.due_on) <= 0 ? "Today" : formatDate(t.due_on)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Nothing planned.</p>
        )}
        {canWrite && (
          <NewFollowUpForm
            customerId={customerId}
            today={today}
            vehicles={vehicles.map((v) => ({ id: v.id, label: formatPlate(v.registration_no) }))}
          />
        )}
      </section>

      <section className="card flex flex-col p-5" aria-labelledby="consent-heading">
        <h2 id="consent-heading" className="text-lg font-semibold">Messages they agreed to</h2>
        <p className="text-sm text-muted">Record what the customer said. WhatsApp and email reminders only go to customers who said yes.</p>
        <div className="divide-y divide-line">
          <ConsentRow customerId={customerId} purpose="reminders" current={reminders?.granted ?? null} since={reminders ? formatDate(reminders.recorded_at) : null} canWrite={canWrite} />
          <ConsentRow customerId={customerId} purpose="marketing" current={marketing?.granted ?? null} since={marketing ? formatDate(marketing.recorded_at) : null} canWrite={canWrite} />
        </div>
      </section>

      {canWrite ? (
        <section className="card p-5"><NotesForm customerId={customerId} notes={notes} /></section>
      ) : (
        notes && (
          <section className="card p-5">
            <h2 className="text-sm font-semibold text-ink-soft">Notes</h2>
            <p className="whitespace-pre-line">{notes}</p>
          </section>
        )
      )}

      <section className="card flex flex-col p-5" aria-labelledby="visits-heading">
        <h2 id="visits-heading" className="mb-2 text-lg font-semibold">Visits</h2>
        {crm.visits.length ? (
          <ul className="divide-y divide-line">
            {crm.visits.map((v) => {
              const work = v.job_card_lines.filter((l) => l.line_type === "labour").map((l) => l.description);
              return (
                <li key={v.id} className="flex flex-col gap-1 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex flex-wrap items-center gap-x-2">
                      {v.source === "carage" ? (
                        <Link href={`/jobs/${v.id}`} className="num font-semibold hover:underline">{v.job_no ?? "Job card"}</Link>
                      ) : (
                        <span className="num font-semibold">{v.job_no}</span>
                      )}
                      <span className="text-sm text-muted">
                        {formatDate(v.opened_at)}
                        {v.vehicles && <> · <span className="num">{formatPlate(v.vehicles.registration_no)}</span></>}
                        {v.odometer_km != null && <> · {formatKm(v.odometer_km)}</>}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="num text-sm font-semibold">{formatRupees(v.total_amount)}</span>
                      {v.source === "carage" && <JobStatusChip status={v.status} />}
                    </span>
                  </div>
                  {work.length > 0 && <p className="text-sm text-ink-soft">{work.slice(0, 6).join(", ")}{work.length > 6 && ` and ${work.length - 6} more`}</p>}
                  {Number(v.due_amount) > 0 && <p className="text-sm font-medium text-danger-ink"><span className="num">{formatRupees(v.due_amount)}</span> still due</p>}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-muted">No visits yet.</p>
        )}
      </section>

      <section className="card flex flex-col p-5" aria-labelledby="log-heading">
        <h2 id="log-heading" className="mb-2 text-lg font-semibold">Calls and messages</h2>
        {crm.interactions.length ? (
          <ul className="divide-y divide-line">
            {crm.interactions.map((i) => (
              <li key={i.id} className="flex flex-col gap-0.5 py-3">
                <span className="text-sm">
                  <span className="font-semibold">{isChannel(i.channel) ? CHANNEL_LABELS[i.channel] : i.channel}</span>
                  {i.outcome && <> · {isOutcome(i.outcome) ? OUTCOME_LABELS[i.outcome] : i.outcome}</>}
                  {i.rating != null && <> · rated <span className="num">{i.rating}</span>/5</>}
                  {i.vehicles && <> · <span className="num">{formatPlate(i.vehicles.registration_no)}</span></>}
                </span>
                {i.note && <span className="text-ink-soft">{i.note}</span>}
                <span className="text-sm text-muted">{formatDateTime(i.created_at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">No calls or messages logged yet. They appear here when someone saves a follow-up.</p>
        )}
      </section>
    </>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: string }) {
  return (
    <div className="card flex flex-col gap-0.5 p-4">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className={`num text-xl font-semibold ${tone ?? ""}`}>{value}</dd>
      {hint && <dd className="text-sm text-muted">{hint}</dd>}
    </div>
  );
}
