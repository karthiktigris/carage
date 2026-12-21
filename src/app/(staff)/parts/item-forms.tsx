"use client";

import { useActionState, useEffect, useRef } from "react";
import { GST_RATES, LABOUR_SAC } from "@/lib/billing/gst";
import { moveStock, saveItem, type ItemState } from "./actions";

function Err({ m }: { m?: string }) {
  return m ? <span role="alert" className="text-sm font-medium text-danger-ink">{m}</span> : null;
}

export type ItemValues = Record<string, string>;

export function ItemForm({ type, values, readOnly }: { type: "part" | "labour"; values: ItemValues; readOnly: boolean }) {
  const [state, action, pending] = useActionState<ItemState, FormData>(saveItem, {});
  const e = state.errors ?? {};
  const tax = values.taxRate || "18";
  return (
    <form action={action} className="card flex flex-col gap-4 p-5">
      <input type="hidden" name="type" value={type} />
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <fieldset disabled={readOnly} className="grid gap-4 sm:grid-cols-2">
        <label className="label sm:col-span-2">
          Name
          <input name="name" defaultValue={values.name} className="field" />
          <Err m={e.name} />
        </label>
        <label className="label">
          {type === "part" ? "Item code" : "Service code"}
          <input name="code" defaultValue={values.code} className="field num" />
        </label>
        {type === "part" && (
          <label className="label">
            OEM part number
            <input name="oemPartNo" defaultValue={values.oemPartNo} className="field num" />
          </label>
        )}
        {type === "part" ? (
          <>
            <label className="label">
              Selling price, GST included (₹)
              <input name="salePrice" inputMode="decimal" defaultValue={values.salePrice} className="field num" />
              <Err m={e.salePrice} />
            </label>
            <label className="label">
              Purchase price (₹)
              <input name="purchasePrice" inputMode="decimal" defaultValue={values.purchasePrice} className="field num" />
              <Err m={e.purchasePrice} />
            </label>
          </>
        ) : (
          <label className="label">
            Rate before GST (₹)
            <input name="rate" inputMode="decimal" defaultValue={values.rate} className="field num" />
            <Err m={e.rate} />
          </label>
        )}
        <label className="label">
          GST
          <select name="taxRate" defaultValue={tax} className="field">
            {[...new Set([...GST_RATES.map(String), tax])].map((r) => (
              <option key={r} value={r}>{r}%</option>
            ))}
          </select>
          <Err m={e.taxRate} />
        </label>
        <label className="label">
          {type === "part" ? "HSN code" : "SAC code"}
          <input name="hsn" inputMode="numeric" defaultValue={values.hsn} placeholder={type === "labour" ? LABOUR_SAC : "e.g. 8708"} className="field num" />
          <Err m={e.hsn} />
        </label>
        {type === "part" && (
          <>
            <label className="label">
              Brand
              <input name="brand" defaultValue={values.brand} className="field" />
            </label>
            <label className="label">
              Unit
              <input name="unit" defaultValue={values.unit || "UNT"} className="field" />
            </label>
            <label className="label">
              Warn when stock is at or below
              <input name="lowStock" inputMode="decimal" defaultValue={values.lowStock} className="field num" />
            </label>
          </>
        )}
        <label className="label">
          In use
          <select name="isActive" defaultValue={values.isActive === "false" ? "off" : "on"} className="field">
            <option value="on">Yes, show in search</option>
            <option value="off">No, hide it</option>
          </select>
        </label>
      </fieldset>
      {state.error && <p role="alert" className="font-medium text-danger-ink">{state.error}</p>}
      {state.saved && <p role="status" className="font-medium text-success-ink">Saved.</p>}
      {!readOnly && <button disabled={pending} className="btn-primary self-start">{pending ? "Saving…" : "Save"}</button>}
    </form>
  );
}

export function StockForm({ partId }: { partId: string }) {
  const [state, action, pending] = useActionState<ItemState, FormData>(moveStock, {});
  const ref = useRef<HTMLFormElement>(null);
  const last = useRef(state.saved);
  useEffect(() => {
    if (state.saved && state.saved !== last.current) {
      last.current = state.saved;
      ref.current?.reset();
    }
  }, [state.saved]);
  const e = state.errors ?? {};
  return (
    <form ref={ref} action={action} className="flex flex-col gap-3">
      <input type="hidden" name="partId" value={partId} />
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="label">
          What happened
          <select name="reason" className="field">
            <option value="purchase">Stock received</option>
            <option value="adjustment">Correction after a count</option>
          </select>
        </label>
        <label className="label">
          Quantity
          <input name="qty" inputMode="decimal" className="field num" placeholder="e.g. 10" />
          <Err m={e.qty} />
        </label>
        <label className="label">
          Note
          <input name="note" className="field" placeholder="Supplier bill no. or reason" />
          <Err m={e.note} />
        </label>
      </div>
      {state.error && <p role="alert" className="font-medium text-danger-ink">{state.error}</p>}
      {state.saved && <p role="status" className="font-medium text-success-ink">Stock updated.</p>}
      <button disabled={pending} className="btn-secondary btn-sm self-start">{pending ? "Saving…" : "Update stock"}</button>
    </form>
  );
}
