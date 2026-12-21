import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { carName, getCar, getGarage } from "@/lib/drvyn/data";
import { CATEGORY_LABEL, EFFICIENCY_LABEL, GROUP_LABEL, UNIT_LABEL, type Group } from "@/lib/drvyn/costs";
import { formatDate, formatKm, formatPlate, formatRupees } from "@/lib/format";
import { deleteEntry } from "./actions";
import { loadCosts } from "./costs-data";

export const metadata: Metadata = { title: "Costs" };

type Props = { params: Promise<{ carId: string }> };

const GROUP_COLOUR: Record<Group, string> = { fuel: "bg-primary", workshop: "bg-accent", insurance: "bg-cyan-700", other: "bg-slate-500" };

export default async function CostsPage({ params }: Props) {
  const { carId } = await params;
  const [car, cars] = await Promise.all([getCar(carId), getGarage()]);
  if (!car) notFound();
  const { fuel, expenses, thisYear, lastYear12, points, avg, year } = await loadCosts(car);
  const maxMonth = Math.max(1, ...thisYear.months.map((m) => m.amount));
  const unit = points.at(-1)?.unit ?? (car.fuel_type === "electric" ? "kwh" : car.fuel_type === "cng" ? "kg" : "l");
  const recent = [
    ...fuel.map((f) => ({ kind: "fuel" as const, id: f.id, on: f.filled_on, title: f.unit === "kwh" ? `Charging, ${f.charger === "public" ? "public" : "home"}` : `${f.unit === "kg" ? "CNG" : "Fuel"}${f.full_tank ? ", full tank" : ""}`, sub: [f.odometer_km != null ? formatKm(f.odometer_km) : null, `${f.quantity} ${UNIT_LABEL[f.unit]}`].filter(Boolean).join(" · "), amount: f.amount })),
    ...expenses.map((e) => ({ kind: "expense" as const, id: e.id, on: e.spent_on, title: CATEGORY_LABEL[e.category], sub: e.note ?? "", amount: e.amount })),
  ].sort((a, b) => b.on.localeCompare(a.on)).slice(0, 12);

  return (
    <>
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] leading-tight font-semibold">Costs</h1>
          <p className="text-sm text-muted">{carName(car)} · <span className="num">{formatPlate(car.registration_no)}</span></p>
        </div>
        <Link href={`/drvyn/costs/${car.id}/add`} className="btn-primary btn-sm">
          <Icon name="plus" size={18} />
          Add
        </Link>
      </div>
      {cars.length > 1 && (
        <nav aria-label="Cars" className="-mx-1 flex gap-2 overflow-x-auto px-1">
          {cars.map((c) => (
            <Link key={c.id} href={`/drvyn/costs/${c.id}`} aria-current={c.id === car.id ? "page" : undefined}
              className={`chip num shrink-0 ${c.id === car.id ? "bg-primary text-white" : "bg-surface text-ink-soft ring-1 ring-line-strong"}`}>
              {formatPlate(c.registration_no)}
            </Link>
          ))}
        </nav>
      )}

      <section className="grid grid-cols-3 gap-2 rounded-2xl bg-ink p-4 text-xs text-slate-300">
        <div><p className="num text-lg font-bold text-white">{formatRupees(thisYear.total)}</p>in {year}</div>
        <div><p className="num text-lg font-bold text-white">{lastYear12.perKm != null ? `₹${lastYear12.perKm.toFixed(2)}` : "–"}</p>per km, last 12 months</div>
        <div><p className="num text-lg font-bold text-white">{avg ?? "–"}</p>{EFFICIENCY_LABEL[unit]}, recent average</div>
      </section>

      {thisYear.total === 0 && fuel.length + expenses.length === 0 ? (
        <section className="card flex flex-col gap-2 p-5">
          <p className="font-semibold">Start with your next fill-up</p>
          <p className="text-sm text-muted">
            Log fuel or charging, tolls, insurance and anything else you spend on the car. Workshop bills from your service history
            are counted for you. Fill the tank full twice and we can work out your mileage.
          </p>
          <Link href={`/drvyn/costs/${car.id}/add`} className="btn-primary mt-1">Add your first entry</Link>
        </section>
      ) : (
        <>
          <section className="card flex flex-col gap-3 p-4">
            <h2 className="text-lg font-semibold">Where it went in {year}</h2>
            <ul className="flex flex-col gap-3">
              {thisYear.byGroup.map((g) => (
                <li key={g.group} className="flex flex-col gap-1">
                  <div className="flex justify-between text-sm">
                    <span className="flex items-center gap-2"><span aria-hidden="true" className={`size-2.5 rounded-sm ${GROUP_COLOUR[g.group]}`} />{GROUP_LABEL[g.group]}</span>
                    <span className="num font-semibold">{formatRupees(g.amount)} <span className="font-normal text-muted">({Math.round(g.share * 100)}%)</span></span>
                  </div>
                  <div className="h-2 rounded-full bg-line" aria-hidden="true">
                    <div className={`h-2 rounded-full ${GROUP_COLOUR[g.group]}`} style={{ width: `${Math.max(2, g.share * 100)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="card flex flex-col gap-2 p-4">
            <h2 className="text-lg font-semibold">Last 6 months</h2>
            <ol className="flex h-36 items-end gap-2">
              {thisYear.months.map((m) => (
                <li key={m.month} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                  <span className="num text-[11px] text-muted">{m.amount ? `₹${Math.round(m.amount / 100) / 10}k` : ""}</span>
                  <span aria-hidden="true" className="w-full max-w-8 rounded-t bg-primary" style={{ height: `${(m.amount / maxMonth) * 100}%`, minHeight: m.amount ? 2 : 0 }} />
                  <span className="text-xs text-muted">{m.label}</span>
                  <span className="sr-only">{formatRupees(m.amount)}</span>
                </li>
              ))}
            </ol>
          </section>

          {points.length > 0 && (
            <section className="card flex flex-col gap-2 p-4">
              <h2 className="text-lg font-semibold">Mileage</h2>
              <ul className="flex flex-col">
                {points.slice(-5).reverse().map((p) => (
                  <li key={p.on + p.km} className="flex justify-between border-t border-line py-2 text-sm first:border-t-0">
                    <span>{formatDate(p.on)} · {formatKm(p.km)} on {p.quantity} {UNIT_LABEL[p.unit]}</span>
                    <span className="num font-semibold">{p.efficiency} {EFFICIENCY_LABEL[p.unit]}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-4 pt-3">
          <h2 className="text-lg font-semibold">Your entries</h2>
          <div className="flex gap-1">
            <a href={`/drvyn/costs/${car.id}/export`} className="btn-link"><Icon name="download" size={16} />CSV</a>
            <Link href={`/drvyn/costs/${car.id}/report`} className="btn-link">PDF report</Link>
          </div>
        </div>
        {recent.length === 0 && <p className="px-4 pb-4 text-sm text-muted">Nothing logged yet.</p>}
        <ul className="mt-2">
          {recent.map((r) => (
            <li key={r.kind + r.id} className="flex items-center gap-3 border-t border-line px-4 py-2.5">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-canvas text-ink-soft">
                <Icon name={r.kind === "fuel" ? (r.title.startsWith("Charging") ? "bolt" : "fuel") : "rupee"} size={18} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{r.title}</span>
                <span className="block truncate text-xs text-muted">{formatDate(r.on)}{r.sub ? ` · ${r.sub}` : ""}</span>
              </span>
              <span className="num text-sm font-bold">{formatRupees(r.amount)}</span>
              <form action={deleteEntry}>
                <input type="hidden" name="kind" value={r.kind} />
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="carId" value={car.id} />
                <button aria-label={`Delete ${r.title} on ${formatDate(r.on)}`} className="flex size-11 items-center justify-center rounded-lg text-muted hover:bg-canvas hover:text-danger-ink">
                  <Icon name="close" size={16} />
                </button>
              </form>
            </li>
          ))}
        </ul>
      </section>
      <p className="text-xs text-muted">Workshop bills from your service history are counted under Service and repairs.</p>
    </>
  );
}
