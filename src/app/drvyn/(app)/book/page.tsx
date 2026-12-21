import type { Metadata } from "next";
import Link from "next/link";
import { carName, getGarage, requireOwner } from "@/lib/drvyn/data";
import { formatDate, formatPlate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { cancelBooking } from "./actions";

export const metadata: Metadata = { title: "Book a service" };

type Props = { searchParams: Promise<{ sent?: string }> };

const STATUS: Record<string, { label: string; className: string }> = {
  requested: { label: "Waiting for the workshop", className: "bg-amber-100 text-amber-900" },
  confirmed: { label: "Confirmed", className: "bg-green-100 text-green-800" },
  declined: { label: "Declined", className: "bg-red-100 text-red-800" },
  cancelled: { label: "Cancelled", className: "bg-slate-100 text-slate-600" },
  checked_in: { label: "At the workshop", className: "bg-primary-soft text-navy" },
};

type Booking = {
  id: string; owner_car_id: string | null; jobs: string[]; drop_off_on: string; notes: string | null;
  status: string; staff_note: string | null; workshop_id: string;
};

export default async function BookPage({ searchParams }: Props) {
  await requireOwner();
  const { sent } = await searchParams;
  const supabase = await createClient();
  const [cars, { data }] = await Promise.all([
    getGarage(),
    supabase.from("service_bookings").select("id, owner_car_id, jobs, drop_off_on, notes, status, staff_note, workshop_id").order("created_at", { ascending: false }).limit(20),
  ]);
  const bookings = (data ?? []) as unknown as Booking[];
  const bookable = cars.filter((c) => c.facts?.workshops.length);
  const plate = new Map(cars.map((c) => [c.id, formatPlate(c.registration_no)]));
  // Owners can't read the workshops table; names come with their garage.
  const workshopName = new Map(cars.flatMap((c) => c.facts?.workshops ?? []).map((w) => [w.id, w.name]));

  return (
    <>
      <div>
        <h1 className="text-[26px] leading-tight font-semibold">Book a service</h1>
        <p className="text-sm text-muted">Ask your workshop for a day. They confirm here and on WhatsApp.</p>
      </div>
      {sent && (
        <p role="status" className="card border-green-300 bg-green-50 p-4 text-sm text-green-900">
          Request sent. Your workshop will confirm the day.
        </p>
      )}

      {bookable.length === 0 ? (
        <section className="card p-5 text-sm text-muted">
          Booking works with workshops that use Carage and have your car on their books. Ask your workshop for a DRVYN invite.
        </section>
      ) : (
        <ul className="flex flex-col gap-2">
          {bookable.map((c) => (
            <li key={c.id}>
              <Link href={`/drvyn/book/${c.id}`} className="card flex items-center justify-between gap-3 p-4 hover:bg-canvas">
                <span>
                  <span className="block font-semibold">{carName(c)}</span>
                  <span className="num block text-sm text-muted">{formatPlate(c.registration_no)}</span>
                </span>
                <span className="btn-primary btn-sm">Book</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {bookings.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">Your bookings</h2>
          <ul className="flex flex-col gap-2">
            {bookings.map((b) => (
              <li key={b.id} className="card flex flex-col gap-1.5 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{formatDate(b.drop_off_on)}</span>
                  <span className={`chip ${STATUS[b.status]?.className}`}>{STATUS[b.status]?.label ?? b.status}</span>
                </div>
                <p className="text-sm text-muted">
                  {workshopName.get(b.workshop_id) ?? "Your workshop"}{b.owner_car_id && plate.get(b.owner_car_id) ? <> · <span className="num">{plate.get(b.owner_car_id)}</span></> : null}
                </p>
                {b.jobs.length > 0 && <p className="text-sm">{b.jobs.join(", ")}</p>}
                {b.staff_note && <p className="text-sm text-ink-soft">Workshop: {b.staff_note}</p>}
                {(b.status === "requested" || b.status === "confirmed") && (
                  <form action={cancelBooking}>
                    <input type="hidden" name="id" value={b.id} />
                    <button className="btn-link-danger -ml-2">Cancel booking</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
