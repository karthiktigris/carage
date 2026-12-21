import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { requireOwner } from "@/lib/drvyn/data";
import { createClient } from "@/lib/supabase/server";
import { addCar } from "../actions";
import { CarForm } from "../car-form";

export const metadata: Metadata = { title: "Add your car" };

export default async function NewCarPage() {
  await requireOwner();
  const supabase = await createClient();
  const { data: makes } = await supabase.from("vehicle_makes").select("id, name").order("name");
  return (
    <>
      <Link href="/drvyn/garage" className="btn-link -ml-2 self-start text-muted">
        <Icon name="arrowLeft" size={18} />
        Garage
      </Link>
      <div>
        <h1 className="text-[26px] leading-tight font-semibold">Add your car</h1>
        <p className="text-sm text-muted">
          Cars your workshop already has on file appear on their own. Add any other car here to track reminders and costs.
        </p>
      </div>
      <CarForm action={addCar} makes={makes ?? []} linked={false} defaults={{}} submitLabel="Add to garage" />
    </>
  );
}
