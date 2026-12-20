import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { getGarage, laterDate } from "@/lib/drvyn/data";
import { dateReminders } from "@/lib/drvyn/reminders";
import { CarSummary } from "../_components/car-summary";
import { ReminderList } from "../_components/reminder-list";

export const metadata: Metadata = { title: "Garage" };

export default async function GaragePage() {
  const cars = await getGarage();

  return (
    <>
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] leading-tight font-semibold">Your garage</h1>
          <p className="text-sm text-muted">{cars.length ? "Here's what your cars need next." : "Add your car to get started."}</p>
        </div>
        <Link href="/drvyn/cars/new" className="btn-secondary btn-sm">
          <Icon name="plus" size={18} />
          Add car
        </Link>
      </div>

      {cars.length === 0 && (
        <section className="card flex flex-col gap-3 p-5">
          <p className="font-semibold">We didn&apos;t find a car linked to your number.</p>
          <p className="text-sm text-muted">
            If your workshop uses Carage, ask them to send you a DRVYN invite on WhatsApp, and your service history will appear
            here. You can also add your car yourself.
          </p>
          <Link href="/drvyn/cars/new" className="btn-primary">Add your car</Link>
        </section>
      )}

      {cars.map((car) => {
        const reminders = dateReminders({
          nextServiceDueOn: car.facts?.next_service_due_on ?? null,
          insuranceExpiryOn: laterDate(car.insurance_expiry_on, car.facts?.insurance_expiry_on),
          pucExpiryOn: laterDate(car.puc_expiry_on, car.facts?.puc_expiry_on),
          batteryFittedOn: car.battery_fitted_on,
        });
        return (
          <section key={car.id} className="flex flex-col gap-3">
            <CarSummary car={car} href={`/drvyn/cars/${car.id}`} />
            <div className="card overflow-hidden">
              <h2 className="px-4 pt-3.5 pb-2.5 text-lg font-semibold">Coming up</h2>
              <ReminderList items={reminders.slice(0, 4)} empty="Nothing due yet. Add your insurance and PUC dates to get reminders." />
            </div>
          </section>
        );
      })}
    </>
  );
}
