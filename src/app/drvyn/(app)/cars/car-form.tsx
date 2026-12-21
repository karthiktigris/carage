"use client";

import { useActionState } from "react";
import type { CarFormState } from "./actions";

type Make = { id: string; name: string };
type Action = (prev: CarFormState, fd: FormData) => Promise<CarFormState>;

export function CarForm({
  action,
  makes,
  linked,
  defaults,
  carId,
  submitLabel,
}: {
  action: Action;
  makes: Make[];
  linked: boolean;
  defaults: Record<string, string>;
  carId?: string;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const v = { ...defaults, ...state.values };
  const err = state.errors ?? {};
  const field = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}, hint?: string) => (
    <label className="label">
      {label}
      <input name={name} defaultValue={v[name] ?? ""} aria-invalid={!!err[name]} className="field" {...props} />
      {hint && !err[name] && <span className="text-[13px] font-normal text-muted">{hint}</span>}
      {err[name] && <span role="alert" className="text-sm font-medium text-danger-ink">{err[name]}</span>}
    </label>
  );

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {carId && <input type="hidden" name="carId" value={carId} />}
      {!linked && (
        <>
          {field("plate", "Registration number", { required: true, autoCapitalize: "characters", placeholder: "TN 37 AB 1234", className: "field num" })}
          <div className="grid grid-cols-2 gap-3">
            <label className="label">
              Make
              <select name="makeId" defaultValue={v.makeId ?? ""} className="field">
                <option value="">Choose</option>
                {makes.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </label>
            {field("model", "Model", { placeholder: "Swift" })}
          </div>
        </>
      )}
      {field("vin", "VIN (chassis number), optional", { autoCapitalize: "characters", className: "field num" }, "17 characters, printed on your RC. It pins down your exact variant.")}
      <div className="grid grid-cols-2 gap-3">
        <label className="label">
          Fuel
          <select name="fuel" defaultValue={v.fuel ?? ""} className="field">
            <option value="">Choose</option>
            <option value="petrol">Petrol</option>
            <option value="diesel">Diesel</option>
            <option value="cng">CNG</option>
            <option value="electric">Electric</option>
            <option value="hybrid">Hybrid</option>
            <option value="lpg">LPG</option>
          </select>
        </label>
        <label className="label">
          Gearbox
          <select name="transmission" defaultValue={v.transmission ?? ""} className="field">
            <option value="">Choose</option>
            <option value="manual">Manual</option>
            <option value="automatic">Automatic</option>
            <option value="amt">AMT</option>
            <option value="cvt">CVT</option>
            <option value="dct">DCT</option>
          </select>
        </label>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {field("year", "Year made", { inputMode: "numeric", className: "field num" })}
        {field("odometer", "Odometer today, km", { inputMode: "numeric", className: "field num" })}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {field("insuranceExpiry", "Insurance expires", { type: "date" })}
        {field("pucExpiry", "PUC expires", { type: "date" })}
      </div>
      {field("batteryFitted", "Battery fitted on", { type: "date" }, "On the battery's sticker or bill. Leave blank if you don't know.")}
      {state.error && <p role="alert" className="text-sm font-medium text-danger-ink">{state.error}</p>}
      <button disabled={pending} className="btn-primary">{pending ? "Saving…" : submitLabel}</button>
    </form>
  );
}
