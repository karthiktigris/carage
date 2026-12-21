import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { Icon } from "@/components/icons";
import { requireActiveOutlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { VEHICLE_COLUMNS, type VehicleRow } from "@/lib/data/vehicles";
import { formatDate, formatPhone } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { VehicleCard } from "../../vehicles/vehicle-card";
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
    .select("id, name, company_name, customer_type, phone, phone_raw, email, address, gstin, whatsapp_opt_in, created_at")
    .eq("id", id)
    .eq("workshop_id", active.workshopId)
    .maybeSingle();
  if (error && error.code !== "22P02") throw new Error(error.message);
  if (!c) notFound();

  const [{ data: vehicles }, { count: visits }, { count: drvynLinks }] = await Promise.all([
    supabase.from("vehicles").select(VEHICLE_COLUMNS).eq("workshop_id", active.workshopId).eq("customer_id", id).order("registration_no"),
    supabase.from("job_cards").select("id", { count: "exact", head: true }).eq("workshop_id", active.workshopId).eq("customer_id", id),
    supabase.from("owner_links").select("id", { count: "exact", head: true }).eq("customer_id", id),
  ]);
  const canAdd = can(active.role, "vehicles.write");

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
          Customer since {formatDate(c.created_at)} · <span className="num">{visits ?? 0}</span> {visits === 1 ? "visit" : "visits"}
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
        {vehicles?.length ? (
          <ul className="flex flex-col gap-2">
            {(vehicles as unknown as VehicleRow[]).map((v) => (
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
