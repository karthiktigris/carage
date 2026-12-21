"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CATEGORY_LABEL, type ExpenseCategory } from "@/lib/drvyn/costs";
import { sendEntry } from "@/lib/drvyn/offline-queue";

type Kind = "fuel" | "charge" | "expense";

export function EntryForm({ carId, fuelUnit, electric, today, lastOdometer }: { carId: string; fuelUnit: "l" | "kg"; electric: boolean; today: string; lastOdometer: number | null }) {
  const router = useRouter();
  const [kind, setKind] = useState<Kind>(electric ? "charge" : "fuel");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [savedOffline, setSavedOffline] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const get = (k: string) => String(fd.get(k) ?? "");
    const base = { clientId: crypto.randomUUID(), carId, on: get("on"), odometerKm: get("odometer"), amount: get("amount"), note: get("note") };
    const entry =
      kind === "expense"
        ? { ...base, kind: "expense", category: get("category") }
        : { ...base, kind: "fuel", quantity: get("quantity"), unit: kind === "charge" ? "kwh" : fuelUnit, fullTank: kind === "charge" || fd.get("fullTank") === "on", charger: kind === "charge" ? get("charger") : null };
    setSaving(true);
    const r = await sendEntry(entry);
    setSaving(false);
    if (r.status === "invalid") return setErrors(r.errors);
    setErrors({});
    if (r.status === "offline") {
      setSavedOffline(true);
      form.reset();
      return;
    }
    router.push(`/drvyn/costs/${carId}`);
    router.refresh();
  }

  const err = (k: string) => errors[k] && <span role="alert" className="text-sm font-medium text-danger-ink">{errors[k]}</span>;
  const tab = (k: Kind, label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={kind === k}
      onClick={() => setKind(k)}
      className={`min-h-11 flex-1 rounded-lg text-sm font-semibold ${kind === k ? "bg-surface text-primary shadow-sm" : "text-muted"}`}
    >
      {label}
    </button>
  );

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <div role="tablist" aria-label="Entry type" className="flex gap-1 rounded-[10px] bg-line p-1">
        {tab("fuel", fuelUnit === "kg" ? "CNG" : "Fuel")}
        {tab("charge", "EV charge")}
        {tab("expense", "Expense")}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="label">
          Date
          <input name="on" type="date" defaultValue={today} max={today} required className="field" />
          {err("on")}
        </label>
        <label className="label">
          Odometer, km
          <input name="odometer" inputMode="numeric" placeholder={lastOdometer ? String(lastOdometer) : ""} required={kind !== "expense"} className="field num" />
          {err("odometerKm")}
        </label>
      </div>
      {kind === "expense" ? (
        <label className="label">
          What for
          <select name="category" required defaultValue="" className="field">
            <option value="" disabled>Choose</option>
            {(Object.keys(CATEGORY_LABEL) as ExpenseCategory[]).map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
          </select>
          {err("category")}
        </label>
      ) : (
        <label className="label">
          {kind === "charge" ? "Energy, kWh" : fuelUnit === "kg" ? "CNG, kg" : "Fuel, litres"}
          <input name="quantity" inputMode="decimal" required className="field num" />
          {err("quantity")}
        </label>
      )}
      <label className="label">
        Amount, ₹
        <input name="amount" inputMode="decimal" required className="field num" />
        {err("amount")}
      </label>
      {kind === "fuel" && (
        <label className="flex min-h-11 items-center gap-3 text-[15px]">
          <input name="fullTank" type="checkbox" defaultChecked className="size-5" />
          Filled the tank full
          <span className="text-[13px] text-muted">(needed to work out mileage)</span>
        </label>
      )}
      {kind === "charge" && (
        <fieldset className="flex gap-4">
          <legend className="mb-1 text-sm font-semibold text-ink-soft">Where</legend>
          <label className="flex min-h-11 items-center gap-2"><input type="radio" name="charger" value="home" defaultChecked className="size-5" />Home</label>
          <label className="flex min-h-11 items-center gap-2"><input type="radio" name="charger" value="public" className="size-5" />Public charger</label>
        </fieldset>
      )}
      <label className="label">
        Note, optional
        <input name="note" maxLength={500} className="field" />
      </label>
      {err("form")}
      {savedOffline && (
        <p role="status" className="rounded-[10px] bg-primary-soft p-3 text-sm text-navy">
          Saved on this phone. It will sync when you&apos;re back online. You can add another.
        </p>
      )}
      <button disabled={saving} className="btn-primary">{saving ? "Saving…" : "Save"}</button>
    </form>
  );
}
