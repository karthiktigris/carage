import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Icon } from "@/components/icons";
import { requireActiveOutlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { lookup } from "@/lib/data/vehicles";
import { formatPhone } from "@/lib/format";
import { normalizeRegistration } from "@/lib/vehicle/registration";
import { LookupBox } from "./lookup-box";
import { VehicleCard } from "./vehicle-card";

export const metadata: Metadata = { title: "Vehicles · Carage" };

type Props = { searchParams: Promise<{ q?: string | string[] }> };

export default function VehiclesPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Lookup searchParams={searchParams} />
    </Suspense>
  );
}

async function Lookup({ searchParams }: Props) {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "customers.read")) redirect("/dashboard");
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw ?? "").trim();
  const canAdd = can(active.role, "vehicles.write");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-[28px] leading-tight font-semibold">Find a vehicle</h1>
          <p className="text-muted">Search by number plate, the owner&apos;s mobile or name, or the VIN.</p>
        </div>
        {canAdd && (
          <Link href="/vehicles/new" className="btn-secondary">
            <Icon name="plus" size={20} />
            New vehicle
          </Link>
        )}
      </div>
      <LookupBox defaultValue={q} autoFocus={!q} />
      {q && (
        <Suspense key={q} fallback={<p className="text-muted">Searching…</p>}>
          <Results workshopId={active.workshopId} q={q} canAdd={canAdd} />
        </Suspense>
      )}
    </div>
  );
}

async function Results({ workshopId, q, canAdd }: { workshopId: string; q: string; canAdd: boolean }) {
  const { query, vehicles, customers } = await lookup(workshopId, q);
  const nothingToSearch = !query.plate && !query.phone && !query.vin && !query.name;
  if (nothingToSearch) return <p className="text-muted">Type at least two letters or digits.</p>;

  const plate = normalizeRegistration(q);
  const addHref = `/vehicles/new?${new URLSearchParams(
    query.phone && query.phone.length === 10 ? { phone: query.phone } : plate.length >= 6 ? { plate } : {},
  )}`;

  if (!vehicles.length && !customers.length) {
    return (
      <section className="card flex flex-col items-start gap-3 p-6">
        <p className="font-semibold">No vehicle or customer matches “{q}”.</p>
        <p className="text-muted">Check the spelling, or try the last four digits of the plate or mobile number.</p>
        {canAdd && (
          <Link href={addHref} className="btn-primary">
            <Icon name="plus" size={20} />
            Add as a new vehicle
          </Link>
        )}
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {vehicles.length > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby="vehicles-heading">
          <h2 id="vehicles-heading" className="text-sm font-semibold tracking-wider text-muted uppercase">
            Vehicles <span className="num">({vehicles.length}{vehicles.length === 40 ? "+" : ""})</span>
          </h2>
          <ul className="flex flex-col gap-2">
            {vehicles.map((v) => (
              <li key={v.id}>
                <VehicleCard vehicle={v} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {customers.length > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby="customers-heading">
          <h2 id="customers-heading" className="text-sm font-semibold tracking-wider text-muted uppercase">
            Customers without a matching vehicle
          </h2>
          <ul className="card divide-y divide-line">
            {customers.map((c) => (
              <li key={c.id}>
                <Link href={`/customers/${c.id}`} className="flex min-h-16 items-center justify-between gap-3 px-4 py-3 hover:bg-canvas">
                  <span className="flex flex-col">
                    <span className="font-semibold">{c.name}</span>
                    <span className="num text-sm text-muted">{c.phone ? formatPhone(c.phone) : c.phone_raw}</span>
                  </span>
                  <Icon name="arrowRight" size={20} className="text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {canAdd && (
        <p className="text-sm text-muted">
          Not the right one?{" "}
          <Link href={addHref} className="btn-link px-0">Add a new vehicle</Link>
        </p>
      )}
    </div>
  );
}
