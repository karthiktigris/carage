import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { carName, carReminders, getCar, getCarPlan } from "@/lib/drvyn/data";
import { formatKm, formatPlate, todayInIndia } from "@/lib/format";
import { BookingForm } from "./booking-form";

export const metadata: Metadata = { title: "Book a service" };

type Props = { params: Promise<{ carId: string }> };

export default async function BookCarPage({ params }: Props) {
  const { carId } = await params;
  const car = await getCar(carId);
  if (!car) notFound();
  const workshops = Array.from(new Map((car.facts?.workshops ?? []).map((w) => [w.id, { id: w.id, name: w.name }])).values());
  const { plan } = await getCarPlan(car);
  const reminders = carReminders(car, plan);

  // Pre-tick what's due now; offer the rest.
  const suggested: { label: string; checked: boolean }[] = [];
  const due = (u: string) => u === "overdue" || u === "due";
  const oil = plan.find((p) => p.key === "engine_oil");
  if (oil) suggested.push({ label: oil.dueKm ? `${formatKm(Math.round(oil.dueKm / 10000) * 10000)} service` : "Periodic service", checked: due(oil.urgency) });
  for (const p of plan.filter((x) => x.key !== "engine_oil" && due(x.urgency))) suggested.push({ label: p.title, checked: true });
  if (reminders.some((r) => r.kind === "puc" && due(r.urgency))) suggested.push({ label: "PUC test", checked: true });
  if (!suggested.some((s) => s.label === "Battery")) suggested.push({ label: "Battery load test", checked: false });
  suggested.push({ label: "General check-up", checked: false });

  const today = todayInIndia();
  const max = new Date(Date.parse(`${today}T00:00:00Z`) + 60 * 86_400_000).toISOString().slice(0, 10);

  return (
    <>
      <Link href="/drvyn/book" className="btn-link -ml-2 self-start text-muted">
        <Icon name="arrowLeft" size={18} />
        Bookings
      </Link>
      <div>
        <h1 className="text-[26px] leading-tight font-semibold">Book a service</h1>
        <p className="text-sm text-muted">{carName(car)} · <span className="num">{formatPlate(car.registration_no)}</span>{workshops.length === 1 && ` · ${workshops[0].name}`}</p>
      </div>
      {workshops.length === 0 ? (
        <p className="text-muted">This car isn&apos;t on a Carage workshop&apos;s books yet.</p>
      ) : (
        <BookingForm carId={car.id} workshops={workshops} suggested={suggested} minDate={today} maxDate={max} />
      )}
    </>
  );
}
