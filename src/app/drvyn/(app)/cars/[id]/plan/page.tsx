import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { carName, getCar, getCarPlan } from "@/lib/drvyn/data";
import type { PlanItem } from "@/lib/drvyn/plan";
import { formatDate, formatKm } from "@/lib/format";
import { carSubtitle } from "../../../_components/car-summary";
import { UrgencyChip } from "../../../_components/reminder-list";

export const metadata: Metadata = { title: "Service plan" };

type Props = { params: Promise<{ id: string }> };

export default async function PlanPage({ params }: Props) {
  const { id } = await params;
  const car = await getCar(id);
  if (!car) notFound();
  const { plan, odometerKm } = await getCarPlan(car);
  const now = plan.filter((p) => p.urgency === "overdue" || p.urgency === "due");
  const later = plan.filter((p) => p.urgency === "soon" || p.urgency === "later");

  return (
    <>
      <Link href={`/drvyn/cars/${car.id}`} className="btn-link -ml-2 self-start text-muted">
        <Icon name="arrowLeft" size={18} />
        {carName(car)}
      </Link>
      <div>
        <h1 className="text-[26px] leading-tight font-semibold">Your service plan</h1>
        <p className="text-sm text-muted">
          For a {[carSubtitle(car), carName(car)].filter(Boolean).join(" ")}
          {odometerKm != null && <> at <span className="num">{formatKm(odometerKm)}</span></>}
        </p>
      </div>
      {odometerKm == null && (
        <p className="card border-amber-300 bg-amber-50 p-4 text-sm">
          Add today&apos;s odometer reading under{" "}
          <Link href={`/drvyn/cars/${car.id}/edit`} className="font-semibold text-primary underline">Update details</Link> so we can
          tell what&apos;s due by kilometres.
        </p>
      )}
      <PlanSection title="Due now" items={now} empty="Nothing is due right now." />
      <PlanSection title="Coming later" items={later} />
      <p className="text-xs leading-relaxed text-muted">
        Based on a typical schedule for your car&apos;s fuel type, what&apos;s on your workshop records, and what cars of the same
        model needed at Carage workshops. Your owner&apos;s manual and your mechanic have the final word.
      </p>
    </>
  );
}

function PlanSection({ title, items, empty }: { title: string; items: PlanItem[]; empty?: string }) {
  if (!items.length && !empty) return null;
  return (
    <section className="card overflow-hidden">
      <h2 className="px-4 pt-3.5 pb-2.5 text-lg font-semibold">{title}</h2>
      {!items.length && <p className="px-4 pb-4 text-sm text-muted">{empty}</p>}
      <ul>
        {items.map((p) => (
          <li key={p.key} className="flex flex-col gap-1 border-t border-line px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">{p.title}</span>
              <UrgencyChip urgency={p.urgency} />
            </div>
            <p className="text-sm leading-snug text-muted">{p.why}</p>
            {p.insight && <p className="text-sm leading-snug text-ink-soft">{p.insight}</p>}
            <p className="text-[13px] font-semibold text-ink-soft">{whenText(p)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function whenText(p: PlanItem): string {
  const last = p.lastDoneOn
    ? `Last done ${formatDate(p.lastDoneOn)}${p.lastDoneKm ? ` at ${formatKm(p.lastDoneKm)}` : ""}`
    : "No record of this yet";
  const next = [p.dueKm != null ? formatKm(p.dueKm) : null, p.dueOn ? formatDate(p.dueOn) : null].filter(Boolean).join(" or ");
  return next ? `${last} · next by ${next}` : last;
}
