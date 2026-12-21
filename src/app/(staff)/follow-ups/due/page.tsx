import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { requireActiveOutlet, type Outlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { dueLabel, type TaskKind } from "@/lib/crm/messages";
import { getRenewals, getServiceDue, openTaskVehicleIds, type VehicleStatus } from "@/lib/data/crm";
import { daysUntil, formatDate, formatKm, formatPlate, todayInIndia } from "@/lib/format";
import { AddToQueueButton } from "../add-follow-up";
import { ContactLinks } from "../contact-links";
import { FollowUpTabs } from "../tabs";

export const metadata: Metadata = { title: "Service due · Carage" };

const BASIS: Record<NonNullable<VehicleStatus["service_due_basis"]>, string> = {
  entered: "date on file",
  km: "by km driven",
  months: "by months since last service",
  months_since_visit: "from last visit",
};

export default function DuePage() {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Due />
    </Suspense>
  );
}

async function Due() {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "customers.read")) redirect("/dashboard");
  await io();
  const today = todayInIndia();
  const [due, renewals] = await Promise.all([getServiceDue(active.workshopId, today), getRenewals(active.workshopId, today)]);
  const queued = await openTaskVehicleIds(active.workshopId, [...due, ...renewals].map((v) => v.vehicle_id));
  const overdue = due.filter((v) => v.service_due_on! < today).length;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-[28px] leading-tight font-semibold">Service due</h1>
        <p className="text-muted">
          Cars due in the next 30 days or overdue by up to 2 months, worked out from the last service and how much each car is driven.
          Cars due within a week go onto today&apos;s follow-ups by themselves.
        </p>
      </div>
      <FollowUpTabs current="/follow-ups/due" />

      <section className="flex flex-col gap-3" aria-labelledby="due-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="due-heading" className="text-xl font-semibold">Due for service</h2>
          <p className="text-sm text-muted">
            <span className="num">{due.length}</span> cars · <span className="num">{overdue}</span> overdue
          </p>
        </div>
        {due.length ? (
          <ul className="card divide-y divide-line">
            {due.map((v) => (
              <DueRow key={v.vehicle_id} v={v} outlet={active} kind="service_due" date={v.service_due_on!} queued={queued.has(v.vehicle_id)} today={today}
                detail={[
                  v.last_service_on ? `Last service ${formatDate(v.last_service_on)}` : v.last_visit_on ? `Last visit ${formatDate(v.last_visit_on)}` : null,
                  v.service_due_basis ? BASIS[v.service_due_basis] : null,
                  v.km_per_day ? `about ${formatKm(Math.round(v.km_per_day * 30))} a month` : null,
                ]} />
            ))}
          </ul>
        ) : (
          <p className="card p-4 text-muted">No cars due for service in the next 30 days.</p>
        )}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="renewal-heading">
        <h2 id="renewal-heading" className="text-xl font-semibold">Insurance and PUC renewals</h2>
        {renewals.length ? (
          <ul className="card divide-y divide-line">
            {renewals.flatMap((v) => {
              const rows = [];
              const insDays = v.insurance_expiry_on ? daysUntil(v.insurance_expiry_on) : null;
              const pucDays = v.puc_expiry_on ? daysUntil(v.puc_expiry_on) : null;
              if (insDays != null && insDays >= 0 && insDays <= 30) {
                rows.push(<DueRow key={`${v.vehicle_id}-ins`} v={v} outlet={active} kind="insurance_renewal" date={v.insurance_expiry_on!} queued={queued.has(v.vehicle_id)} today={today} label={`Insurance expires ${formatDate(v.insurance_expiry_on)}`} />);
              }
              if (pucDays != null && pucDays >= 0 && pucDays <= 15) {
                rows.push(<DueRow key={`${v.vehicle_id}-puc`} v={v} outlet={active} kind="puc_renewal" date={v.puc_expiry_on!} queued={queued.has(v.vehicle_id)} today={today} label={`PUC expires ${formatDate(v.puc_expiry_on)}`} />);
              }
              return rows;
            })}
          </ul>
        ) : (
          <p className="card p-4 text-muted">No insurance or PUC expiring soon among cars with dates on file.</p>
        )}
      </section>
    </div>
  );
}

function DueRow({
  v,
  outlet,
  kind,
  date,
  queued,
  label,
  detail = [],
  today,
}: {
  v: VehicleStatus;
  outlet: Outlet;
  kind: TaskKind;
  date: string;
  queued: boolean;
  label?: string;
  detail?: (string | null)[];
  today: string;
}) {
  const days = daysUntil(date);
  const car = [v.make_name, v.model_name].filter(Boolean).join(" ");
  const canWrite = can(outlet.role, "customers.write");
  return (
    <li className="flex flex-col gap-3 px-4 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <Link href={`/vehicles/${v.vehicle_id}`} className="num font-semibold tracking-wide hover:underline">
            {formatPlate(v.registration_no)}
          </Link>
          <span className="text-sm text-muted">
            {[car, v.customer_name].filter(Boolean).join(" · ")}
            {v.customer_id && (
              <>
                {" · "}
                <Link href={`/customers/${v.customer_id}`} className="font-semibold text-primary hover:underline">Profile</Link>
              </>
            )}
          </span>
          <span className={`text-sm font-medium ${days < 0 ? "text-danger-ink" : "text-ink-soft"}`}>{label ?? dueLabel(days)}</span>
          {detail.filter(Boolean).length > 0 && <span className="text-sm text-muted">{detail.filter(Boolean).join(" · ")}</span>}
        </div>
        {queued ? (
          <span className="chip bg-primary-soft text-primary">On follow-ups</span>
        ) : (
          canWrite && v.customer_id && (
            <AddToQueueButton customerId={v.customer_id} vehicleId={v.vehicle_id} kind="service_due" reason={label ?? `Service ${dueLabel(days).toLowerCase()}`} />
          )
        )}
      </div>
      <ContactLinks
        target={{
          kind,
          customerName: v.customer_name,
          phone: v.phone,
          email: v.email,
          whatsappOptIn: v.whatsapp_opt_in ?? false,
          remindersConsent: v.reminders_consent,
          registrationNo: v.registration_no,
          vehicleName: car || null,
          date,
          outletName: outlet.name,
          today,
        }}
      />
    </li>
  );
}
