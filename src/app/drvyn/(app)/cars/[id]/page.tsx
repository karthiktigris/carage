import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { getCar, getHistory, laterDate } from "@/lib/drvyn/data";
import { dateReminders } from "@/lib/drvyn/reminders";
import { CarSummary } from "../../_components/car-summary";
import { HistoryList } from "../../_components/history-list";
import { ReminderList } from "../../_components/reminder-list";

export const metadata: Metadata = { title: "Your car" };

type Props = { params: Promise<{ id: string }> };

export default async function CarPage({ params }: Props) {
  const { id } = await params;
  const car = await getCar(id);
  if (!car) notFound();
  const history = car.identity_id ? await getHistory(car.id) : [];
  const reminders = dateReminders({
    nextServiceDueOn: car.facts?.next_service_due_on ?? null,
    insuranceExpiryOn: laterDate(car.insurance_expiry_on, car.facts?.insurance_expiry_on),
    pucExpiryOn: laterDate(car.puc_expiry_on, car.facts?.puc_expiry_on),
    batteryFittedOn: car.battery_fitted_on,
  });

  return (
    <>
      <Link href="/drvyn/garage" className="btn-link -ml-2 self-start text-muted">
        <Icon name="arrowLeft" size={18} />
        Garage
      </Link>
      <CarSummary car={car} />
      <div className="grid grid-cols-2 gap-2">
        <Link href={`/drvyn/cars/${car.id}/edit`} className="btn-secondary btn-sm">
          <Icon name="pen" size={18} />
          Update details
        </Link>
      </div>

      <section className="card overflow-hidden">
        <h2 className="px-4 pt-3.5 pb-2.5 text-lg font-semibold">Coming up</h2>
        <ReminderList items={reminders} empty="Nothing due yet. Add your insurance and PUC dates under Update details." />
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-semibold">Service history</h2>
          <span className="text-sm text-muted">{history.length} {history.length === 1 ? "visit" : "visits"}</span>
        </div>
        {car.identity_id ? (
          <HistoryList visits={history} />
        ) : (
          <p className="text-sm text-muted">
            This car isn&apos;t linked to a workshop yet. When a Carage workshop services it, ask them for a DRVYN invite and its
            history shows up here.
          </p>
        )}
      </section>
    </>
  );
}
