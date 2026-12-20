import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { carName, getCar } from "@/lib/drvyn/data";
import { CATEGORY_LABEL, GROUP_LABEL, UNIT_LABEL } from "@/lib/drvyn/costs";
import { formatDate, formatKm, formatPlate, formatRupees, todayInIndia } from "@/lib/format";
import { carSubtitle } from "../../../_components/car-summary";
import { loadCosts } from "../costs-data";
import { PrintButton } from "./print-button";

export const metadata: Metadata = { title: "Car report" };

type Props = { params: Promise<{ carId: string }> };

/** A printable record of the car: service history, fuel and expenses. "Save as PDF" in the print dialog makes the PDF. */
export default async function ReportPage({ params }: Props) {
  const { carId } = await params;
  const car = await getCar(carId);
  if (!car) notFound();
  const { fuel, expenses, history, lastYear12 } = await loadCosts(car);

  return (
    <article className="flex flex-col gap-5 print:text-[12px]">
      <Link href={`/drvyn/costs/${car.id}`} className="btn-link -ml-2 self-start text-muted print:hidden">
        <Icon name="arrowLeft" size={18} />
        Costs
      </Link>
      <header className="flex flex-col gap-1">
        <p className="text-sm font-bold tracking-[0.25em]">DRVYN · CAR REPORT</p>
        <h1 className="text-2xl font-semibold">{carName(car)} <span className="num">{formatPlate(car.registration_no)}</span></h1>
        <p className="text-sm text-muted">{carSubtitle(car)}{car.vin && <> · VIN <span className="num">{car.vin}</span></>} · Made on {formatDate(todayInIndia())}</p>
      </header>
      <PrintButton />

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Last 12 months</h2>
        <table className="w-full text-sm">
          <tbody>
            {lastYear12.byGroup.map((g) => (
              <tr key={g.group} className="border-t border-line"><td className="py-1.5">{GROUP_LABEL[g.group]}</td><td className="num py-1.5 text-right">{formatRupees(g.amount)}</td></tr>
            ))}
            <tr className="border-t-2 border-ink font-semibold"><td className="py-1.5">Total</td><td className="num py-1.5 text-right">{formatRupees(lastYear12.total)}</td></tr>
            {lastYear12.perKm != null && (
              <tr><td className="py-1.5 text-muted">Cost per km ({formatKm(lastYear12.kmDriven)} driven)</td><td className="num py-1.5 text-right">₹{lastYear12.perKm.toFixed(2)}</td></tr>
            )}
          </tbody>
        </table>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Service history</h2>
        {history.length === 0 ? <p className="text-sm text-muted">No workshop visits on record.</p> : (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-muted"><th className="py-1 font-medium">Date</th><th className="py-1 font-medium">Odometer</th><th className="py-1 font-medium">Work</th><th className="py-1 text-right font-medium">Amount</th></tr></thead>
            <tbody>
              {history.map((v) => (
                <tr key={v.job_id} className="border-t border-line align-top">
                  <td className="py-1.5 pr-2 whitespace-nowrap">{formatDate(v.opened_at)}</td>
                  <td className="num py-1.5 pr-2 whitespace-nowrap">{v.odometer_km ? formatKm(v.odometer_km) : ""}</td>
                  <td className="py-1.5 pr-2">{[...v.labour, ...v.parts].join(", ") || v.department}<span className="block text-xs text-muted">{v.workshop_name}</span></td>
                  <td className="num py-1.5 text-right whitespace-nowrap">{v.own_visit && v.total_amount ? formatRupees(v.total_amount) : v.own_visit ? "" : "Earlier owner"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {fuel.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">Fuel and charging</h2>
          <table className="w-full text-sm">
            <tbody>
              {fuel.map((f) => (
                <tr key={f.id} className="border-t border-line">
                  <td className="py-1.5 pr-2">{formatDate(f.filled_on)}</td>
                  <td className="num py-1.5 pr-2">{f.odometer_km != null ? formatKm(f.odometer_km) : ""}</td>
                  <td className="num py-1.5 pr-2">{f.quantity} {UNIT_LABEL[f.unit]}</td>
                  <td className="num py-1.5 text-right">{formatRupees(f.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {expenses.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">Other expenses</h2>
          <table className="w-full text-sm">
            <tbody>
              {expenses.map((e) => (
                <tr key={e.id} className="border-t border-line">
                  <td className="py-1.5 pr-2">{formatDate(e.spent_on)}</td>
                  <td className="py-1.5 pr-2">{CATEGORY_LABEL[e.category]}{e.note && <span className="text-muted"> · {e.note}</span>}</td>
                  <td className="num py-1.5 text-right">{formatRupees(e.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </article>
  );
}
