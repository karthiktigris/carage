import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { Icon } from "@/components/icons";
import { requireActiveOutlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { getVehicle, makeModel } from "@/lib/data/vehicles";
import { formatPlate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { CheckInForm } from "./check-in-form";

export const metadata: Metadata = { title: "Check in · Carage" };

type Props = { params: Promise<{ id: string }> };

export default function CheckInPage({ params }: Props) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <CheckIn params={params} />
    </Suspense>
  );
}

async function CheckIn({ params }: Props) {
  const { id } = await params;
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "vehicles.write") || !can(active.role, "jobs.write")) redirect(`/vehicles/${id}`);
  const vehicle = await getVehicle(id);
  if (!vehicle || vehicle.workshop_id !== active.workshopId) notFound();

  // An open job on this car is usually a mistake: show it before a second one is made.
  const supabase = await createClient();
  const { data: open } = await supabase
    .from("job_cards")
    .select("id, job_no")
    .eq("vehicle_id", vehicle.id)
    .in("status", ["draft", "estimate_sent", "in_progress", "on_hold", "awaiting_parts", "ready", "reopened", "outsourced"])
    .eq("source", "carage")
    .limit(1);

  let whatsappOptIn = false;
  if (vehicle.customer_id) {
    const { data } = await supabase.from("customers").select("whatsapp_opt_in").eq("id", vehicle.customer_id).maybeSingle();
    whatsappOptIn = !!data?.whatsapp_opt_in;
  }

  return (
    <div className="flex flex-col gap-6">
      <Link href={`/vehicles/${vehicle.id}`} className="btn-link -ml-2 self-start text-muted">
        <Icon name="arrowLeft" size={18} />
        Back to vehicle
      </Link>
      <div className="flex flex-col gap-1">
        <p className="text-sm font-semibold tracking-wider text-primary uppercase">Check in</p>
        <h1 className="num text-[28px] leading-tight font-semibold tracking-wide">{formatPlate(vehicle.registration_no)}</h1>
        <p className="text-ink-soft">{makeModel(vehicle)}{vehicle.customers && ` · ${vehicle.customers.name}`}</p>
      </div>
      {open?.[0] && (
        <p className="card flex flex-wrap items-center gap-2 border-amber-300 bg-amber-50 p-4 text-sm">
          <Icon name="alert" size={18} className="text-amber-800" />
          This car already has an open job card
          <Link href={`/jobs/${open[0].id}`} className="btn-link num px-1">{open[0].job_no}</Link>
          Check in again only if it&apos;s a separate visit.
        </p>
      )}
      <CheckInForm
        workshopId={active.workshopId}
        vehicleId={vehicle.id}
        vinPending={!vehicle.vin}
        hasOwner={!!vehicle.customer_id}
        ownerName={vehicle.customers?.name ?? ""}
        lastOdometer={vehicle.odometer_km}
        whatsappOptIn={whatsappOptIn}
      />
    </div>
  );
}
