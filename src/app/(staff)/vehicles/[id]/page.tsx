import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { JobStatusChip } from "@/components/status-chip";
import { requireActiveOutlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { getServiceHistory, getVehicle, makeModel, type HistoryJob, type VehicleRow } from "@/lib/data/vehicles";
import { daysUntil, formatDate, formatKm, formatPhone, formatPlate, formatRupees } from "@/lib/format";
import { VinBadge } from "../vehicle-card";
import { VinCapture } from "./vin-capture";

export const metadata: Metadata = { title: "Vehicle · Carage" };

type Props = { params: Promise<{ id: string }> };

export default function VehiclePage({ params }: Props) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <VehicleProfile params={params} />
    </Suspense>
  );
}

const FUEL_LABELS: Record<string, string> = {
  petrol: "Petrol", diesel: "Diesel", cng: "CNG", lpg: "LPG", electric: "Electric", hybrid: "Hybrid", other: "Other",
};

const TRANSMISSION_LABELS: Record<string, string> = {
  manual: "Manual", automatic: "Automatic", amt: "AMT", cvt: "CVT", dct: "DCT", other: "Other gearbox",
};

async function VehicleProfile({ params }: Props) {
  const { id } = await params;
  const { active } = await requireActiveOutlet();
  const vehicle = await getVehicle(id);
  if (!vehicle) notFound();

  const ownOutlet = vehicle.workshop_id === active.workshopId;
  const canWrite = ownOutlet && can(active.role, "vehicles.write");
  const canCheckIn = ownOutlet && can(active.role, "vehicles.write") && can(active.role, "jobs.write");
  const showOwner = can(active.role, "customers.read");
  const specs = [
    vehicle.fuel_type && FUEL_LABELS[vehicle.fuel_type],
    vehicle.transmission && (TRANSMISSION_LABELS[vehicle.transmission] ?? vehicle.transmission),
    vehicle.manufacture_year,
    vehicle.colour,
  ].filter(Boolean);

  return (
    <div className="flex flex-col gap-6">
      <Link href="/vehicles" className="btn-link -ml-2 self-start text-muted">
        <Icon name="arrowLeft" size={18} />
        Search
      </Link>

      <section className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="num text-[32px] leading-tight font-semibold tracking-wide">{formatPlate(vehicle.registration_no)}</h1>
          <p className="text-lg text-ink-soft">{makeModel(vehicle)}</p>
          {specs.length > 0 && <p className="text-muted">{specs.join(" · ")}</p>}
          <div className="mt-1 flex flex-wrap gap-2">
            <VinBadge status={vehicle.vin_status} />
            {vehicle.needs_review && <span className="chip bg-amber-100 text-amber-800">Imported, needs review</span>}
            {!ownOutlet && <span className="chip bg-primary-soft text-primary">Network record, read only</span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {canWrite && (
            <Link href={`/vehicles/${vehicle.id}/edit`} className="btn-secondary">
              <Icon name="pen" size={18} />
              Edit
            </Link>
          )}
          {canCheckIn && (
            <Link href={`/vehicles/${vehicle.id}/check-in`} className="btn-primary">
              <Icon name="checkIn" size={20} />
              Check in
            </Link>
          )}
        </div>
      </section>

      {vehicle.vin_status === "pending" && (
        <section className="card flex flex-col gap-3 border-amber-300 bg-amber-50 p-5">
          <div className="flex items-start gap-3">
            <Icon name="alert" size={22} className="mt-0.5 shrink-0 text-amber-800" />
            <div className="flex flex-col gap-1">
              <h2 className="font-semibold">VIN needed before the next job card</h2>
              <p className="text-sm text-ink-soft">
                This car came from OKMechanic without a VIN. Read it off the chassis plate or RC and save it here.
                It links this car&apos;s history across outlets.
              </p>
            </div>
          </div>
          {canWrite && <VinCapture vehicleId={vehicle.id} />}
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-[2fr_3fr]">
        <div className="flex flex-col gap-4">
          {vehicle.vin && (
            <section className="card flex flex-col gap-1 p-5">
              <h2 className="text-sm font-semibold tracking-wider text-muted uppercase">VIN</h2>
              <p className="num text-lg font-semibold tracking-wider break-all">{vehicle.vin}</p>
            </section>
          )}
          {showOwner && <OwnerCard vehicle={vehicle} />}
          <DueCard vehicle={vehicle} />
        </div>
        <Suspense fallback={<section className="card p-5 text-muted">Loading service history…</section>}>
          <History vehicle={vehicle} activeWorkshopId={active.workshopId} showAmounts={can(active.role, "billing.read")} />
        </Suspense>
      </div>
    </div>
  );
}

function OwnerCard({ vehicle }: { vehicle: VehicleRow }) {
  const c = vehicle.customers;
  return (
    <section className="card flex flex-col gap-3 p-5">
      <h2 className="text-sm font-semibold tracking-wider text-muted uppercase">Owner</h2>
      {c ? (
        <>
          <Link href={`/customers/${c.id}`} className="text-lg font-semibold text-primary hover:underline">{c.name}</Link>
          {c.phone && (
            <a href={`tel:+91${c.phone}`} className="btn-secondary btn-sm self-start">
              <Icon name="phone" size={18} />
              <span className="num">{formatPhone(c.phone)}</span>
            </a>
          )}
        </>
      ) : (
        <p className="text-muted">No owner linked. Add one at check-in.</p>
      )}
    </section>
  );
}

function DueBadge({ date }: { date: string | null }) {
  if (!date) return <span className="text-muted">Not recorded</span>;
  const days = daysUntil(date);
  const tone = days < 0 ? "text-danger-ink" : days <= 30 ? "text-amber-800" : "text-ink";
  const note = days < 0 ? `${-days} days overdue` : days === 0 ? "today" : days <= 30 ? `in ${days} days` : null;
  return (
    <span className={`font-semibold ${tone}`}>
      {formatDate(date)}
      {note && <span className="block text-sm font-normal">{note}</span>}
    </span>
  );
}

function DueCard({ vehicle }: { vehicle: VehicleRow }) {
  const rows: [string, React.ReactNode][] = [
    ["Odometer", vehicle.odometer_km != null
      ? <span className="num font-semibold">{formatKm(vehicle.odometer_km)}{vehicle.odometer_recorded_on && <span className="block font-sans text-sm font-normal text-muted">on {formatDate(vehicle.odometer_recorded_on)}</span>}</span>
      : <span className="text-muted">Not recorded</span>],
    ["Next service", <DueBadge key="s" date={vehicle.next_service_due_on} />],
    ["Insurance", <DueBadge key="i" date={vehicle.insurance_expiry_on} />],
    ["PUC", <DueBadge key="p" date={vehicle.puc_expiry_on} />],
  ];
  return (
    <section className="card flex flex-col p-5">
      <h2 className="mb-2 text-sm font-semibold tracking-wider text-muted uppercase">Readings and due dates</h2>
      <dl className="divide-y divide-line">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-start justify-between gap-4 py-2.5">
            <dt className="text-ink-soft">{label}</dt>
            <dd className="text-right">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

async function History({ vehicle, activeWorkshopId, showAmounts }: { vehicle: VehicleRow; activeWorkshopId: string; showAmounts: boolean }) {
  const jobs = await getServiceHistory(vehicle, activeWorkshopId);
  const outlets = new Set(jobs.map((j) => j.workshop_id)).size;
  return (
    <section className="card flex flex-col p-5" aria-labelledby="history-heading">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="history-heading" className="text-lg font-semibold">Service history</h2>
        <p className="text-sm text-muted">
          <span className="num">{jobs.length}</span> {jobs.length === 1 ? "visit" : "visits"}
          {outlets > 1 && <> across <span className="num">{outlets}</span> outlets</>}
        </p>
      </div>
      {jobs.length === 0 ? (
        <p className="text-muted">No visits yet. The first check-in starts the history.</p>
      ) : (
        <ol className="flex flex-col">
          {jobs.map((j) => (
            <HistoryItem key={j.id} job={j} showAmount={showAmounts && j.ownOutlet} />
          ))}
        </ol>
      )}
    </section>
  );
}

function HistoryItem({ job, showAmount }: { job: HistoryJob; showAmount: boolean }) {
  const labour = job.job_card_lines.filter((l) => l.line_type === "labour").map((l) => l.description);
  const parts = job.job_card_lines.filter((l) => l.line_type === "part").map((l) => l.description);
  const meta = [
    !job.ownOutlet ? job.outletName : null,
    job.odometer_km != null ? formatKm(job.odometer_km) : null,
    job.department && job.department !== "GENERAL" ? job.department.toLowerCase() : null,
  ].filter((m): m is string => !!m);
  const title = (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="font-semibold">{formatDate(job.opened_at)}</span>
      {job.job_no && <span className="num text-sm text-muted">{job.job_no}</span>}
      <JobStatusChip status={job.status} />
    </span>
  );
  return (
    <li className="relative border-l-2 border-line py-3 pl-5 last:pb-0">
      <span aria-hidden="true" className="absolute top-[18px] -left-[7px] size-3 rounded-full border-2 border-surface bg-primary" />
      <div className="flex flex-wrap items-start justify-between gap-2">
        {job.ownOutlet && job.source === "carage" ? (
          <Link href={`/jobs/${job.id}`} className="hover:underline">{title}</Link>
        ) : (
          title
        )}
        {showAmount && job.total_amount > 0 && <span className="num font-semibold">{formatRupees(job.total_amount)}</span>}
      </div>
      {meta.length > 0 && (
        <p className="mt-0.5 text-sm text-muted">
          {!job.ownOutlet && <span className="font-semibold text-primary">{job.outletName}</span>}
          {!job.ownOutlet && meta.length > 1 && " · "}
          {meta.filter((m) => m !== job.outletName).join(" · ")}
        </p>
      )}
      {job.customer_remark && <p className="mt-1 text-sm">Complaint: {job.customer_remark}</p>}
      {labour.length > 0 && <p className="mt-1 text-sm text-ink-soft"><span className="font-semibold">Work:</span> {shortList(labour)}</p>}
      {parts.length > 0 && <p className="mt-1 text-sm text-ink-soft"><span className="font-semibold">Parts:</span> {shortList(parts)}</p>}
    </li>
  );
}

/** First few items, then "and N more", so a big accident job doesn't fill the screen. */
function shortList(items: string[], max = 8) {
  if (items.length <= max) return items.join(", ");
  return `${items.slice(0, max).join(", ")} and ${items.length - max} more`;
}
