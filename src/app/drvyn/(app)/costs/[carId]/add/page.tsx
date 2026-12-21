import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { bestOdometer, carName, getCar } from "@/lib/drvyn/data";
import { formatPlate, todayInIndia } from "@/lib/format";
import { EntryForm } from "./entry-form";

export const metadata: Metadata = { title: "Add an entry" };

type Props = { params: Promise<{ carId: string }> };

export default async function AddEntryPage({ params }: Props) {
  const { carId } = await params;
  const car = await getCar(carId);
  if (!car) notFound();
  return (
    <>
      <Link href={`/drvyn/costs/${car.id}`} className="btn-link -ml-2 self-start text-muted">
        <Icon name="arrowLeft" size={18} />
        Costs
      </Link>
      <div>
        <h1 className="text-[26px] leading-tight font-semibold">Add an entry</h1>
        <p className="text-sm text-muted">{carName(car)} · <span className="num">{formatPlate(car.registration_no)}</span></p>
      </div>
      <EntryForm carId={car.id} fuelUnit={car.fuel_type === "cng" ? "kg" : "l"} electric={car.fuel_type === "electric"} today={todayInIndia()} lastOdometer={bestOdometer(car, car.facts).km} />
    </>
  );
}
