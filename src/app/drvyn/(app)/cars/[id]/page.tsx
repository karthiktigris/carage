import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { carReminders, getCar, getCarPlan } from "@/lib/drvyn/data";
import { CarSummary } from "../../_components/car-summary";
import { HistoryList } from "../../_components/history-list";
import { ReminderList } from "../../_components/reminder-list";

export const metadata: Metadata = { title: "Your car" };

type Props = { params: Promise<{ id: string }> };

export default async function CarPage({ params }: Props) {
  const { id } = await params;
  const car = await getCar(id);
  if (!car) notFound();
  const { history, plan } = await getCarPlan(car);
  const reminders = carReminders(car, plan);

  return (
    <>
      <Link href="/drvyn/garage" className="btn-link -ml-2 self-start text-muted">
        <Icon name="arrowLeft" size={18} />
        Garage
      </Link>
      <CarSummary car={car} />
      <Link href={`/drvyn/cars/${car.id}/scan`} className="btn-primary btn-sm">
        <Icon name="scan" size={18} />
        Scan insurance, RC, PUC, VIN or battery
      </Link>
      <div className="grid grid-cols-2 gap-2">
        <Link href={`/drvyn/cars/${car.id}/plan`} className="btn-secondary btn-sm">
          <Icon name="list" size={18} />
          Service plan
        </Link>
        <Link href={`/drvyn/cars/${car.id}/edit`} className="btn-secondary btn-sm">
          <Icon name="pen" size={18} />
          Update details
        </Link>
      </div>

      <section className="card overflow-hidden">
        <h2 className="px-4 pt-3.5 pb-2.5 text-lg font-semibold">Coming up</h2>
        <ReminderList items={reminders} empty="Nothing due yet. Scan your insurance and PUC to get reminders before they run out." />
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
