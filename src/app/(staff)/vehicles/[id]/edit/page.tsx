import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { Icon } from "@/components/icons";
import { requireActiveOutlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { getVehicle } from "@/lib/data/vehicles";
import { createClient } from "@/lib/supabase/server";
import { formatPlate } from "@/lib/format";
import { VehicleForm } from "../../vehicle-form";

export const metadata: Metadata = { title: "Edit vehicle · Carage" };

type Props = { params: Promise<{ id: string }> };

export default function EditVehiclePage({ params }: Props) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <EditVehicle params={params} />
    </Suspense>
  );
}

async function EditVehicle({ params }: Props) {
  const { id } = await params;
  const { active } = await requireActiveOutlet();
  const vehicle = await getVehicle(id);
  if (!vehicle || vehicle.workshop_id !== active.workshopId) notFound();
  if (!can(active.role, "vehicles.write")) redirect(`/vehicles/${id}`);
  const supabase = await createClient();
  const { data: makes } = await supabase.from("vehicle_makes").select("id, name").order("name");

  const initial: Record<string, string> = {
    vehicleId: vehicle.id,
    plate: vehicle.registration_no,
    vin: vehicle.vin ?? "",
    makeId: vehicle.make_id ?? "",
    model: vehicle.vehicle_models?.name ?? vehicle.model_text ?? "",
    fuel: vehicle.fuel_type ?? "",
    transmission: vehicle.transmission ?? "",
    year: vehicle.manufacture_year ? String(vehicle.manufacture_year) : "",
    colour: vehicle.colour ?? "",
    insuranceExpiry: vehicle.insurance_expiry_on ?? "",
    pucExpiry: vehicle.puc_expiry_on ?? "",
    nextServiceDue: vehicle.next_service_due_on ?? "",
  };

  return (
    <div className="flex flex-col gap-6">
      <Link href={`/vehicles/${id}`} className="btn-link -ml-2 self-start text-muted">
        <Icon name="arrowLeft" size={18} />
        Back to vehicle
      </Link>
      <h1 className="text-[28px] leading-tight font-semibold">
        Edit <span className="num">{formatPlate(vehicle.registration_no)}</span>
      </h1>
      <VehicleForm mode="edit" makes={makes ?? []} initial={initial} vinRequired={vehicle.vin != null} />
    </div>
  );
}
