import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Icon } from "@/components/icons";
import { requireActiveOutlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { VehicleForm } from "../vehicle-form";

export const metadata: Metadata = { title: "New vehicle · Carage" };

type Props = { searchParams: Promise<{ plate?: string; phone?: string }> };

export default function NewVehiclePage({ searchParams }: Props) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <NewVehicle searchParams={searchParams} />
    </Suspense>
  );
}

async function NewVehicle({ searchParams }: Props) {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "vehicles.write")) redirect("/vehicles");
  const { plate = "", phone = "" } = await searchParams;
  const supabase = await createClient();
  const { data: makes } = await supabase.from("vehicle_makes").select("id, name").order("name");

  let customerName = "";
  if (phone) {
    const { data } = await supabase.from("customers").select("name").eq("workshop_id", active.workshopId).eq("phone", phone).maybeSingle();
    customerName = data?.name ?? "";
  }

  return (
    <div className="flex flex-col gap-6">
      <Link href="/vehicles" className="btn-link -ml-2 self-start text-muted">
        <Icon name="arrowLeft" size={18} />
        Back to search
      </Link>
      <div className="flex flex-col gap-1">
        <h1 className="text-[28px] leading-tight font-semibold">New vehicle</h1>
        <p className="text-muted">Every new vehicle needs its VIN, so its history follows the car, not the plate.</p>
      </div>
      <VehicleForm mode="new" makes={makes ?? []} initial={{ plate, phone, customerName }} />
    </div>
  );
}
