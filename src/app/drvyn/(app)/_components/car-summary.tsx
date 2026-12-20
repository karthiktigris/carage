import Link from "next/link";
import { bestOdometer, carName, type GarageCar } from "@/lib/drvyn/car";
import { formatKm, formatPlate } from "@/lib/format";

const FUEL: Record<string, string> = {
  petrol: "Petrol", diesel: "Diesel", cng: "CNG", lpg: "LPG", electric: "Electric", hybrid: "Hybrid", other: "Other fuel",
};

export function carSubtitle(car: GarageCar): string {
  return [
    car.vehicle_variants?.name,
    car.fuel_type ? FUEL[car.fuel_type] : null,
    car.transmission ? car.transmission[0].toUpperCase() + car.transmission.slice(1) : null,
    car.manufacture_year,
  ].filter(Boolean).join(" · ");
}

/** The dark summary card at the top of a car's screens. */
export function CarSummary({ car, href }: { car: GarageCar; href?: string }) {
  const odo = bestOdometer(car, car.facts);
  const age = car.manufacture_year ? new Date().getFullYear() - car.manufacture_year : null;
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xl font-semibold">{carName(car)}</p>
          {carSubtitle(car) && <p className="text-sm text-slate-300">{carSubtitle(car)}</p>}
        </div>
        <span className="num shrink-0 rounded-md bg-white px-2 py-0.5 text-sm font-bold text-ink">{formatPlate(car.registration_no)}</span>
      </div>
      <dl className="grid grid-cols-3 gap-2 text-xs text-slate-300">
        <div>
          <dd className="num text-lg font-bold text-white">{odo.km != null ? formatKm(odo.km).replace(" km", "") : "–"}</dd>
          <dt>km</dt>
        </div>
        <div>
          <dd className="num text-lg font-bold text-white">{car.facts?.visits ?? 0}</dd>
          <dt>workshop visits</dt>
        </div>
        <div>
          <dd className="num text-lg font-bold text-white">{age != null ? age : "–"}</dd>
          <dt>years old</dt>
        </div>
      </dl>
    </>
  );
  const cls = "flex flex-col gap-3 rounded-2xl bg-ink p-4 text-white";
  return href ? (
    <Link href={href} className={`${cls} transition-colors duration-150 hover:bg-slate-800`}>{body}</Link>
  ) : (
    <section className={cls}>{body}</section>
  );
}
