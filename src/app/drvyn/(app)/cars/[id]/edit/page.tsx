import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { carName, getCar } from "@/lib/drvyn/data";
import { formatPlate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { markSold, updateCar } from "../../actions";
import { CarForm } from "../../car-form";

export const metadata: Metadata = { title: "Car details" };

type Props = { params: Promise<{ id: string }> };

export default async function EditCarPage({ params }: Props) {
  const { id } = await params;
  const car = await getCar(id);
  if (!car) notFound();
  const supabase = await createClient();
  const { data: makes } = await supabase.from("vehicle_makes").select("id, name").order("name");
  const linked = !!car.identity_id;
  const defaults: Record<string, string> = {
    plate: formatPlate(car.registration_no),
    makeId: car.make_id ?? "",
    model: car.vehicle_models?.name ?? car.model_text ?? "",
    vin: car.vin ?? "",
    fuel: car.fuel_type ?? "",
    transmission: car.transmission ?? "",
    year: car.manufacture_year ? String(car.manufacture_year) : "",
    odometer: "",
    insuranceExpiry: car.insurance_expiry_on ?? car.facts?.insurance_expiry_on ?? "",
    pucExpiry: car.puc_expiry_on ?? car.facts?.puc_expiry_on ?? "",
    batteryFitted: car.battery_fitted_on ?? "",
  };
  return (
    <>
      <Link href={`/drvyn/cars/${car.id}`} className="btn-link -ml-2 self-start text-muted">
        <Icon name="arrowLeft" size={18} />
        {carName(car)}
      </Link>
      <div>
        <h1 className="text-[26px] leading-tight font-semibold">Update details</h1>
        <p className="text-sm text-muted">
          <span className="num">{formatPlate(car.registration_no)}</span>
          {linked && " · Plate, make and model come from your workshop"}
        </p>
      </div>
      <CarForm action={updateCar} makes={makes ?? []} linked={linked} defaults={defaults} carId={car.id} submitLabel="Save" />
      <form action={markSold} className="card flex flex-col gap-2 p-4">
        <input type="hidden" name="carId" value={car.id} />
        <p className="font-semibold">Sold this car?</p>
        <p className="text-sm text-muted">It leaves your garage and you stop getting its reminders. Your workshop&apos;s records stay as they are.</p>
        <button className="btn-link-danger -ml-2 self-start">I sold this car</button>
      </form>
    </>
  );
}
