import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { JobStatusChip } from "@/components/status-chip";
import { requireActiveOutlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { makeModel } from "@/lib/data/vehicles";
import { formatDateTime, formatKm, formatPhone, formatPlate } from "@/lib/format";
import { FUEL_LEVELS, PHOTO_LABELS, type PhotoKind } from "@/lib/jobs/check-in";
import { createClient } from "@/lib/supabase/server";
import { BillingSection } from "./billing-section";
import { StatusControl } from "./status-control";

export const metadata: Metadata = { title: "Job card · Carage" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ checkedIn?: string }> };

export default function JobPage(props: Props) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Job {...props} />
    </Suspense>
  );
}

type JobRow = {
  id: string;
  workshop_id: string;
  job_no: string | null;
  status: string;
  source: string;
  total_amount: number;
  received_amount: number;
  opened_at: string;
  promised_at: string | null;
  odometer_km: number | null;
  fuel_level_pct: number | null;
  customer_remark: string | null;
  belongings: string | null;
  vin_at_open: string | null;
  checkin_signature_path: string | null;
  checkin_signed_name: string | null;
  checkin_signed_at: string | null;
  vehicles: {
    id: string;
    registration_no: string;
    make_text: string | null;
    model_text: string | null;
    vehicle_makes: { name: string } | null;
    vehicle_models: { name: string } | null;
  } | null;
  customers: { id: string; name: string; phone: string | null; gstin: string | null; address: string | null } | null;
  job_card_photos: { id: string; kind: PhotoKind; storage_path: string }[];
};

async function Job({ params, searchParams }: Props) {
  const { id } = await params;
  const { checkedIn } = await searchParams;
  const { active } = await requireActiveOutlet();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("job_cards")
    .select(
      "id, workshop_id, job_no, status, source, total_amount, received_amount, opened_at, promised_at, odometer_km, fuel_level_pct, customer_remark, belongings, vin_at_open, checkin_signature_path, checkin_signed_name, checkin_signed_at, vehicles(id, registration_no, make_text, model_text, vehicle_makes(name), vehicle_models(name)), customers(id, name, phone, gstin, address), job_card_photos(id, kind, storage_path)",
    )
    .eq("id", id)
    .eq("workshop_id", active.workshopId)
    .maybeSingle();
  if (error && error.code !== "22P02") throw new Error(error.message);
  if (!data) notFound();
  const job = data as unknown as JobRow;
  // Fails quietly until the billing database update adds state_code.
  const { data: outlet } = await supabase.from("workshops").select("gstin, state_code").eq("id", job.workshop_id).maybeSingle();
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;

  const paths = [...job.job_card_photos.map((p) => p.storage_path), ...(job.checkin_signature_path ? [job.checkin_signature_path] : [])];
  const urls = new Map<string, string>();
  if (paths.length) {
    const { data: signed } = await supabase.storage.from("job-media").createSignedUrls(paths, 60 * 60);
    for (const s of signed ?? []) if (s.signedUrl && s.path) urls.set(s.path, s.signedUrl);
  }
  const fuel = FUEL_LEVELS.find((f) => f.pct === job.fuel_level_pct);
  const showCustomer = can(active.role, "customers.read") && job.customers;

  return (
    <div className="flex flex-col gap-6">
      {checkedIn && (
        <p role="status" className="card flex items-center gap-3 border-green-200 bg-green-50 p-4 font-semibold text-success-ink">
          <Icon name="check" size={22} />
          Checked in. Job card {job.job_no} is open.
        </p>
      )}

      <section className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <p className="num text-sm font-semibold tracking-wider text-primary">{job.job_no ?? "Job card"}</p>
          {job.vehicles && (
            <Link href={`/vehicles/${job.vehicles.id}`} className="num text-[28px] leading-tight font-semibold tracking-wide hover:underline">
              {formatPlate(job.vehicles.registration_no)}
            </Link>
          )}
          {job.vehicles && <p className="text-ink-soft">{makeModel(job.vehicles)}</p>}
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <JobStatusChip status={job.status} />
            <span className="text-sm text-muted">Opened {formatDateTime(job.opened_at)}</span>
          </div>
        </div>
        {showCustomer && job.customers && (
          <div className="card flex flex-col gap-2 p-4">
            <Link href={`/customers/${job.customers.id}`} className="font-semibold text-primary hover:underline">{job.customers.name}</Link>
            {job.customers.phone && (
              <a href={`tel:+91${job.customers.phone}`} className="btn-secondary btn-sm">
                <Icon name="phone" size={18} />
                <span className="num">{formatPhone(job.customers.phone)}</span>
              </a>
            )}
          </div>
        )}
      </section>

      <StatusControl jobId={job.id} status={job.status} role={active.role} due={Number(job.total_amount) - Number(job.received_amount)} />

      <BillingSection
        role={active.role}
        origin={origin}
        job={{
          id: job.id,
          workshopId: job.workshop_id,
          jobNo: job.job_no,
          status: job.status,
          source: job.source,
          registrationNo: job.vehicles?.registration_no ?? null,
          customer: showCustomer && job.customers ? job.customers : null,
          supplierState: outlet?.gstin?.slice(0, 2) ?? outlet?.state_code ?? null,
          totalAmount: Number(job.total_amount),
          receivedAmount: Number(job.received_amount),
        }}
      />

      <h2 className="mt-2 text-xl font-semibold">Check-in</h2>
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Odometer" value={job.odometer_km != null ? <span className="num">{formatKm(job.odometer_km)}</span> : "Not recorded"} />
        <Stat
          label="Fuel"
          value={fuel ? (
            <span className="flex flex-col gap-1.5">
              {fuel.label}
              <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-line">
                <span className="block h-full rounded-full bg-accent" style={{ width: `${fuel.pct}%` }} />
              </span>
            </span>
          ) : "Not recorded"}
        />
        <Stat label="Promised" value={job.promised_at ? formatDateTime(job.promised_at) : "Not set"} />
        <Stat label="VIN" value={<span className="num text-sm break-all">{job.vin_at_open ?? "Pending"}</span>} />
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="card flex flex-col gap-2 p-5">
          <h2 className="text-sm font-semibold tracking-wider text-muted uppercase">Customer&apos;s complaint</h2>
          <p className="whitespace-pre-line">{job.customer_remark ?? <span className="text-muted">None recorded</span>}</p>
        </div>
        <div className="card flex flex-col gap-2 p-5">
          <h2 className="text-sm font-semibold tracking-wider text-muted uppercase">Belongings in the car</h2>
          {job.belongings ? (
            <ul className="flex flex-wrap gap-2">
              {job.belongings.split(",").map((b) => (
                <li key={b} className="chip bg-canvas text-ink-soft">{b.trim()}</li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">None</p>
          )}
        </div>
      </section>

      <section className="card flex flex-col gap-3 p-5">
        <h2 className="text-lg font-semibold">Check-in photos</h2>
        {job.job_card_photos.length ? (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {job.job_card_photos.map((p) => (
              <li key={p.id} className="flex flex-col gap-1">
                {urls.get(p.storage_path) ? (
                  <a href={urls.get(p.storage_path)} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-[10px] border border-line">
                    {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from private storage */}
                    <img src={urls.get(p.storage_path)} alt={`${PHOTO_LABELS[p.kind]} at check-in`} className="aspect-[4/3] w-full object-cover" />
                  </a>
                ) : (
                  <span className="flex aspect-[4/3] items-center justify-center rounded-[10px] bg-canvas text-sm text-muted">Not available</span>
                )}
                <span className="text-sm text-ink-soft">{PHOTO_LABELS[p.kind]}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">No photos taken.</p>
        )}
      </section>

      {job.checkin_signature_path && (
        <section className="card flex flex-col gap-2 p-5">
          <h2 className="text-sm font-semibold tracking-wider text-muted uppercase">Signed at check-in</h2>
          {urls.get(job.checkin_signature_path) && (
            // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from private storage
            <img src={urls.get(job.checkin_signature_path)} alt={`Signature of ${job.checkin_signed_name ?? "the customer"}`} className="h-28 w-auto self-start" />
          )}
          <p className="text-sm text-ink-soft">
            {job.checkin_signed_name}
            {job.checkin_signed_at && `, ${formatDateTime(job.checkin_signed_at)}`}
          </p>
        </section>
      )}

    </div>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="card flex flex-col gap-1 p-4">
      <span className="text-sm text-muted">{label}</span>
      <span className="font-semibold">{value}</span>
    </div>
  );
}
