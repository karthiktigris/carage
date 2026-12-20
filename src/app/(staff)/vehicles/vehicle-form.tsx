"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { VinInput } from "@/components/vin-input";
import { createClient } from "@/lib/supabase/client";
import { createVehicle, updateVehicle, type VehicleFormState } from "./actions";

export type Make = { id: string; name: string };

const FUELS: [string, string][] = [
  ["petrol", "Petrol"], ["diesel", "Diesel"], ["cng", "CNG"], ["lpg", "LPG"],
  ["electric", "Electric"], ["hybrid", "Hybrid"], ["other", "Other"],
];
const TRANSMISSIONS: [string, string][] = [
  ["manual", "Manual"], ["automatic", "Automatic"], ["amt", "AMT"], ["cvt", "CVT"], ["dct", "DCT"], ["other", "Other"],
];

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <span role="alert" className="text-sm font-medium text-danger-ink">{message}</span>;
}

export function VehicleForm({
  mode,
  makes,
  initial,
  vinRequired = true,
}: {
  mode: "new" | "edit";
  makes: Make[];
  initial: Record<string, string>;
  vinRequired?: boolean;
}) {
  const [state, action, pending] = useActionState<VehicleFormState, FormData>(mode === "new" ? createVehicle : updateVehicle, {});
  const v = state.values ?? initial;
  const e = state.errors ?? {};
  const [makeId, setMakeId] = useState(v.makeId ?? "");
  const [models, setModels] = useState<string[]>([]);

  useEffect(() => {
    if (!makeId) return;
    let cancelled = false;
    createClient()
      .from("vehicle_models")
      .select("name")
      .eq("make_id", makeId)
      .order("name")
      .limit(300)
      .then(({ data }) => {
        if (!cancelled) setModels((data ?? []).map((m) => m.name as string));
      });
    return () => {
      cancelled = true;
    };
  }, [makeId]);

  // Remount fields when the server sends values back, so defaults refresh.
  const formKey = JSON.stringify(state.values ?? {});

  return (
    <form key={formKey} action={action} className="flex flex-col gap-6" noValidate>
      {mode === "edit" && <input type="hidden" name="vehicleId" value={v.vehicleId} />}

      {mode === "new" && (
        <fieldset className="card grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
          <legend className="sr-only">Owner</legend>
          <h2 className="text-lg font-semibold sm:col-span-2">Owner</h2>
          <label className="label">
            <span>Mobile number <span className="text-danger-ink">*</span></span>
            <input name="phone" type="tel" inputMode="numeric" autoComplete="off" defaultValue={v.phone} className="field num" placeholder="98765 43210" aria-invalid={!!e.phone} />
            <FieldError message={e.phone} />
            <span className="text-[13px] font-normal text-muted">An existing customer with this number is reused.</span>
          </label>
          <label className="label">
            <span>Name <span className="text-danger-ink">*</span></span>
            <input name="customerName" autoComplete="off" defaultValue={v.customerName} className="field" aria-invalid={!!e.customerName} />
            <FieldError message={e.customerName} />
          </label>
          <label className="label sm:col-span-2">
            Email (optional)
            <input name="email" type="email" autoComplete="off" defaultValue={v.email} className="field" />
          </label>
        </fieldset>
      )}

      <fieldset className="card grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
        <legend className="sr-only">Vehicle</legend>
        <h2 className="text-lg font-semibold sm:col-span-2">Vehicle</h2>
        <label className="label">
          <span>Number plate <span className="text-danger-ink">*</span></span>
          <input name="plate" autoCapitalize="characters" autoComplete="off" defaultValue={v.plate} className="field num tracking-wide uppercase" placeholder="TN 38 AX 0174" aria-invalid={!!e.plate} />
          <FieldError message={e.plate} />
        </label>
        <div className="sm:col-span-2">
          <VinInput defaultValue={v.vin} required={vinRequired} error={e.vin} />
          {state.existingId && (
            <Link href={`/vehicles/${state.existingId}`} className="btn-link px-0">Open the existing vehicle</Link>
          )}
        </div>
        <label className="label">
          Make
          <select name="makeId" value={makeId} onChange={(ev) => { setMakeId(ev.target.value); setModels([]); }} className="field">
            <option value="">Choose make</option>
            {makes.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
        </label>
        <label className="label">
          Model
          <input name="model" list="model-options" autoComplete="off" defaultValue={v.model} className="field" placeholder="Swift" />
          <datalist id="model-options">
            {models.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </label>
        <label className="label">
          Fuel
          <select name="fuel" defaultValue={v.fuel ?? ""} className="field">
            <option value="">Not recorded</option>
            {FUELS.map(([val, label]) => (
              <option key={val} value={val}>{label}</option>
            ))}
          </select>
        </label>
        <label className="label">
          Gearbox
          <select name="transmission" defaultValue={v.transmission ?? ""} className="field">
            <option value="">Not recorded</option>
            {TRANSMISSIONS.map(([val, label]) => (
              <option key={val} value={val}>{label}</option>
            ))}
          </select>
        </label>
        <label className="label">
          Year of manufacture
          <input name="year" inputMode="numeric" maxLength={4} defaultValue={v.year} className="field num" placeholder="2019" aria-invalid={!!e.year} />
          <FieldError message={e.year} />
        </label>
        <label className="label">
          Colour
          <input name="colour" defaultValue={v.colour} className="field" placeholder="Pearl white" />
        </label>
      </fieldset>

      <fieldset className="card grid grid-cols-1 gap-4 p-5 sm:grid-cols-3">
        <legend className="sr-only">Due dates</legend>
        <div className="flex flex-col gap-1 sm:col-span-3">
          <h2 className="text-lg font-semibold">Due dates</h2>
          <p className="text-sm text-muted">Used for reminders here and in the owner&apos;s DRVYN app.</p>
        </div>
        <label className="label">
          Insurance expires
          <input name="insuranceExpiry" type="date" defaultValue={v.insuranceExpiry} className="field" />
        </label>
        <label className="label">
          PUC expires
          <input name="pucExpiry" type="date" defaultValue={v.pucExpiry} className="field" />
        </label>
        <label className="label">
          Next service due
          <input name="nextServiceDue" type="date" defaultValue={v.nextServiceDue} className="field" />
        </label>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        {mode === "new" ? (
          <>
            <button name="intent" value="checkin" disabled={pending} className="btn-primary">
              {pending ? "Saving…" : "Save and check in"}
            </button>
            <button name="intent" value="save" disabled={pending} className="btn-secondary">Save only</button>
          </>
        ) : (
          <button disabled={pending} className="btn-primary">{pending ? "Saving…" : "Save changes"}</button>
        )}
        {state.error && <p role="alert" className="text-sm font-medium text-danger-ink">{state.error}</p>}
        {Object.keys(e).length > 0 && !state.error && (
          <p role="alert" className="text-sm font-medium text-danger-ink">Fix the fields marked above.</p>
        )}
      </div>
    </form>
  );
}
