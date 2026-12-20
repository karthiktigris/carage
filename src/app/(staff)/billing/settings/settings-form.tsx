"use client";

import { useActionState } from "react";
import { STATE_NAMES } from "@/lib/billing/gst";
import { saveBillingSettings, type SettingsState } from "./actions";

export type Settings = Record<string, string>;

function Err({ m }: { m?: string }) {
  return m ? <span role="alert" className="text-sm font-medium text-danger-ink">{m}</span> : null;
}

export function SettingsForm({ values }: { values: Settings }) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(saveBillingSettings, {});
  const e = state.errors ?? {};
  return (
    <form action={action} className="card flex flex-col gap-4 p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="label sm:col-span-2">
          Registered business name <span className="font-normal text-muted">(as on the GST certificate)</span>
          <input name="legalName" defaultValue={values.legal_name} className="field" />
        </label>
        <label className="label">
          GSTIN
          <input name="gstin" defaultValue={values.gstin} maxLength={15} className="field num uppercase" />
          <Err m={e.gstin} />
        </label>
        <label className="label">
          State <span className="font-normal text-muted">(taken from the GSTIN when it is set)</span>
          <select name="stateCode" defaultValue={values.state_code} className="field">
            <option value="">Choose…</option>
            {Object.entries(STATE_NAMES).map(([code, name]) => (
              <option key={code} value={code}>{name} ({code})</option>
            ))}
          </select>
          <Err m={e.stateCode} />
        </label>
        <label className="label sm:col-span-2">
          Address
          <input name="address" defaultValue={values.address} className="field" />
        </label>
        <label className="label">
          City
          <input name="city" defaultValue={values.city} className="field" />
        </label>
        <label className="label">
          State name on the bill
          <input name="state" defaultValue={values.state} className="field" placeholder="Tamil Nadu" />
        </label>
        <label className="label">
          PIN code
          <input name="pincode" inputMode="numeric" defaultValue={values.pincode} className="field num" />
          <Err m={e.pincode} />
        </label>
        <label className="label">
          Phone
          <input name="phone" inputMode="tel" defaultValue={values.phone} className="field num" />
        </label>
        <label className="label">
          Email
          <input name="email" type="email" defaultValue={values.email} className="field" />
        </label>
        <label className="label">
          Invoice number prefix
          <input name="invoicePrefix" defaultValue={values.invoice_prefix || "INV"} maxLength={5} className="field num uppercase" />
          <span className="text-sm font-normal text-muted">Numbers run per financial year: {(values.invoice_prefix || "INV")}/26-27/0001.</span>
          <Err m={e.invoicePrefix} />
        </label>
        <label className="label">
          UPI ID <span className="font-normal text-muted">(printed on the invoice)</span>
          <input name="upiId" defaultValue={values.upi_id} className="field num" />
        </label>
        <label className="label sm:col-span-2">
          Bank details
          <textarea name="bankDetails" defaultValue={values.bank_details} rows={3} className="field py-2" />
        </label>
        <label className="label sm:col-span-2">
          Terms printed on invoices
          <textarea name="invoiceTerms" defaultValue={values.invoice_terms} rows={3} className="field py-2" placeholder="e.g. Warranty on parts as per manufacturer. Goods once fitted are not taken back." />
        </label>
      </div>
      {state.error && <p role="alert" className="font-medium text-danger-ink">{state.error}</p>}
      {state.saved && <p role="status" className="font-medium text-success-ink">Saved.</p>}
      <button disabled={pending} className="btn-primary self-start">{pending ? "Saving…" : "Save"}</button>
    </form>
  );
}
