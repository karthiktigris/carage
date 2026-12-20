"use client";

import Link from "next/link";
import { useActionState } from "react";
import { VinInput } from "@/components/vin-input";
import { captureVin, type VehicleFormState } from "../actions";

export function VinCapture({ vehicleId }: { vehicleId: string }) {
  const [state, action, pending] = useActionState<VehicleFormState, FormData>(captureVin, {});
  return (
    <form key={JSON.stringify(state.values ?? {})} action={action} className="flex flex-col gap-3">
      <input type="hidden" name="vehicleId" value={vehicleId} />
      <VinInput defaultValue={state.values?.vin} required error={state.errors?.vin ?? state.error} />
      {state.existingId && (
        <Link href={`/vehicles/${state.existingId}`} className="btn-link self-start px-0">Open the vehicle with this VIN</Link>
      )}
      <button disabled={pending} className="btn-accent self-start">{pending ? "Saving…" : "Save VIN"}</button>
    </form>
  );
}
