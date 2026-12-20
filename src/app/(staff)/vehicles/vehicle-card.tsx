import Link from "next/link";
import { Icon } from "@/components/icons";
import { makeModel, type VehicleRow } from "@/lib/data/vehicles";
import { formatPhone, formatPlate } from "@/lib/format";

export function VinBadge({ status }: { status: VehicleRow["vin_status"] }) {
  if (status === "pending") {
    return (
      <span className="chip bg-amber-100 text-amber-800">
        <Icon name="alert" size={14} />
        VIN pending
      </span>
    );
  }
  return (
    <span className="chip bg-green-100 text-success-ink">
      <Icon name="check" size={14} />
      VIN {status === "verified" ? "verified" : "on file"}
    </span>
  );
}

export function VehicleCard({ vehicle, showOwner = true }: { vehicle: VehicleRow; showOwner?: boolean }) {
  return (
    <Link
      href={`/vehicles/${vehicle.id}`}
      className="card flex min-h-20 items-center gap-4 p-4 transition-colors duration-150 hover:border-primary/40 hover:bg-primary-soft/30"
    >
      <span className="flex size-11 shrink-0 items-center justify-center rounded-[10px] bg-canvas text-ink-soft">
        <Icon name="car" size={22} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="num text-lg font-semibold tracking-wide">{formatPlate(vehicle.registration_no)}</p>
        <p className="truncate text-sm text-ink-soft">{makeModel(vehicle)}</p>
        {showOwner && vehicle.customers && (
          <p className="truncate text-sm text-muted">
            {vehicle.customers.name}
            {vehicle.customers.phone && <span className="num"> · {formatPhone(vehicle.customers.phone)}</span>}
          </p>
        )}
      </div>
      <div className="hidden sm:block">
        <VinBadge status={vehicle.vin_status} />
      </div>
      <Icon name="arrowRight" size={20} className="shrink-0 text-muted" />
    </Link>
  );
}
