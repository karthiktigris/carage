"use client";

import { useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icons";
import { GST_RATES, LABOUR_SAC, formatMoney, lineAmounts, parseAmount } from "@/lib/billing/gst";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from "@/lib/billing/money";
import { todayInIndia } from "@/lib/format";
import {
  addLine,
  cancelInvoice,
  issueInvoice,
  recordDecisions,
  recordPayment,
  searchCatalog,
  sendEstimate,
  type CatalogItem,
  type FormState,
} from "./actions";

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <span role="alert" className="text-sm font-medium text-danger-ink">
      {message}
    </span>
  );
}

function FormError({ state }: { state: FormState }) {
  if (!state.error) return null;
  return (
    <p role="alert" className="rounded-[10px] border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-danger-ink">
      {state.error}
    </p>
  );
}

// ---------------------------------------------------------------------------
// Add a line: search the parts or labour master, or type a free line
// ---------------------------------------------------------------------------
type Draft = {
  masterId: string;
  description: string;
  itemCode: string;
  hsn: string;
  unit: string;
  qty: string;
  rate: string;
  discount: string;
  taxRate: string;
  includesTax: boolean;
  stock: number | null;
};

const emptyDraft = (type: "part" | "labour"): Draft => ({
  masterId: "", description: "", itemCode: "", hsn: "", unit: "", qty: "1", rate: "", discount: "",
  taxRate: "18", includesTax: type === "part", stock: null,
});

export function AddLineForm({ target, jobId, estimateId }: { target: "job" | "estimate"; jobId: string; estimateId?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addLine, {});
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<"part" | "labour">("labour");
  const [draft, setDraft] = useState<Draft>(emptyDraft("labour"));
  const [results, setResults] = useState<CatalogItem[]>([]);
  const [searching, startSearch] = useTransition();
  const seq = useRef(0);
  const id = useId();

  // Clear the form after a successful add, ready for the next line.
  const lastOk = useRef(state.ok);
  useEffect(() => {
    if (state.ok && state.ok !== lastOk.current) {
      lastOk.current = state.ok;
      setDraft(emptyDraft(type));
      setResults([]);
    }
  }, [state.ok, type]);

  function search(q: string) {
    setDraft((d) => ({ ...d, description: q, masterId: "" }));
    const n = ++seq.current;
    if (q.trim().length < 2) {
      setResults([]);
      return;
    }
    startSearch(async () => {
      const found = await searchCatalog(q, type);
      if (n === seq.current) setResults(found);
    });
  }

  function pick(item: CatalogItem) {
    setDraft({
      masterId: item.id,
      description: item.name,
      itemCode: item.code ?? "",
      hsn: item.hsn ?? (item.kind === "labour" ? LABOUR_SAC : ""),
      unit: item.unit ?? "",
      qty: "1",
      rate: item.rate != null ? String(item.rate) : "",
      discount: "",
      taxRate: item.taxRate != null ? String(item.taxRate) : "18",
      includesTax: item.kind === "part",
      stock: item.stock,
    });
    setResults([]);
  }

  const preview = (() => {
    const qty = parseAmount(draft.qty);
    const rate = parseAmount(draft.rate);
    if (qty == null || rate == null) return null;
    return lineAmounts({ qty, rate, discount: parseAmount(draft.discount) ?? 0, taxRate: parseAmount(draft.taxRate), includesTax: draft.includesTax });
  })();

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-secondary btn-sm self-start">
        <Icon name="plus" size={18} />
        Add work or part
      </button>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4 rounded-xl border border-line-strong bg-canvas p-4">
      <input type="hidden" name="target" value={target} />
      <input type="hidden" name="jobId" value={jobId} />
      {estimateId && <input type="hidden" name="estimateId" value={estimateId} />}
      <input type="hidden" name="lineType" value={type} />
      <input type="hidden" name="masterId" value={draft.masterId} />
      <input type="hidden" name="itemCode" value={draft.itemCode} />
      <input type="hidden" name="unit" value={draft.unit} />

      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">Line type</legend>
        {(["labour", "part"] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={type === t}
            onClick={() => {
              setType(t);
              setDraft(emptyDraft(t));
              setResults([]);
            }}
            className={`chip min-h-11 px-4 text-sm ${type === t ? "bg-navy text-white" : "border border-line bg-surface text-ink-soft"}`}
          >
            {t === "labour" ? "Labour / service" : "Part"}
          </button>
        ))}
      </fieldset>

      <div className="relative flex flex-col gap-1.5">
        <label htmlFor={`${id}-desc`} className="text-sm font-semibold text-ink-soft">
          {type === "labour" ? "Service" : "Part"} <span className="font-normal text-muted">(search the master list, or type your own)</span>
        </label>
        <input
          id={`${id}-desc`}
          name="description"
          value={draft.description}
          onChange={(e) => search(e.target.value)}
          autoComplete="off"
          className="field"
          placeholder={type === "labour" ? "e.g. Wheel alignment" : "e.g. Oil filter or part code"}
          aria-invalid={!!state.errors?.description}
          role="combobox"
          aria-expanded={results.length > 0}
          aria-controls={`${id}-results`}
        />
        <FieldError message={state.errors?.description} />
        {(results.length > 0 || searching) && (
          <ul id={`${id}-results`} role="listbox" className="card absolute top-full z-10 mt-1 max-h-80 w-full overflow-auto shadow-lg">
            {searching && !results.length && <li className="px-4 py-3 text-sm text-muted">Searching…</li>}
            {results.map((r) => (
              <li key={r.id} role="option" aria-selected={false}>
                <button type="button" onClick={() => pick(r)} className="flex min-h-12 w-full flex-wrap items-center justify-between gap-2 px-4 py-2 text-left hover:bg-canvas">
                  <span className="flex flex-col">
                    <span className="font-medium">{r.name}</span>
                    <span className="num text-xs text-muted">
                      {[r.code, r.hsn && `HSN ${r.hsn}`, r.stock != null && `Stock ${r.stock}`].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="num text-sm font-semibold">
                    {r.rate != null ? formatMoney(r.rate) : "No price"}
                    {r.taxRate != null && <span className="font-normal text-muted"> · {r.taxRate}%</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {draft.stock != null && draft.stock <= 0 && (
        <p className="text-sm text-amber-800">No stock recorded for this part. It can still be billed; stock will show below zero.</p>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <label className="label">
          Qty
          <input name="qty" inputMode="decimal" value={draft.qty} onChange={(e) => setDraft({ ...draft, qty: e.target.value })} className="field num" aria-invalid={!!state.errors?.qty} />
          <FieldError message={state.errors?.qty} />
        </label>
        <label className="label">
          Price (₹)
          <input name="rate" inputMode="decimal" value={draft.rate} onChange={(e) => setDraft({ ...draft, rate: e.target.value })} className="field num" aria-invalid={!!state.errors?.rate} />
          <FieldError message={state.errors?.rate} />
        </label>
        <label className="label">
          Discount (₹)
          <input name="discount" inputMode="decimal" value={draft.discount} onChange={(e) => setDraft({ ...draft, discount: e.target.value })} className="field num" placeholder="0" aria-invalid={!!state.errors?.discount} />
          <FieldError message={state.errors?.discount} />
        </label>
        <label className="label">
          GST
          <select name="taxRate" value={draft.taxRate} onChange={(e) => setDraft({ ...draft, taxRate: e.target.value })} className="field">
            {[...new Set([...GST_RATES.map(String), draft.taxRate])].map((r) => (
              <option key={r} value={r}>{r}%</option>
            ))}
          </select>
          <FieldError message={state.errors?.taxRate} />
        </label>
        <label className="label">
          {type === "labour" ? "SAC" : "HSN"}
          <input name="hsn" value={draft.hsn} onChange={(e) => setDraft({ ...draft, hsn: e.target.value })} className="field num" placeholder={type === "labour" ? LABOUR_SAC : ""} />
        </label>
      </div>

      <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
        <input type="checkbox" name="includesTax" checked={draft.includesTax} onChange={(e) => setDraft({ ...draft, includesTax: e.target.checked })} className="size-5 accent-primary" />
        Price includes GST {type === "part" ? "(MRP)" : ""}
      </label>

      {preview && (
        <p className="num text-sm text-ink-soft">
          Taxable {formatMoney(preview.taxable)} + GST {formatMoney(preview.tax)} = <strong className="text-ink">{formatMoney(preview.total)}</strong>
        </p>
      )}

      <FormError state={state} />
      <div className="flex flex-wrap gap-2">
        <button disabled={pending} className="btn-primary btn-sm">{pending ? "Adding…" : "Add line"}</button>
        <button type="button" onClick={() => setOpen(false)} className="btn-secondary btn-sm">Done</button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Estimate: send, share, record the customer's answer
// ---------------------------------------------------------------------------
export function SendEstimateButton({ jobId, estimateId }: { jobId: string; estimateId: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(sendEstimate, {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="jobId" value={jobId} />
      <input type="hidden" name="estimateId" value={estimateId} />
      <FormError state={state} />
      <button disabled={pending} className="btn-accent self-start">
        <Icon name="estimate" size={20} />
        {pending ? "Sending…" : "Send for approval"}
      </button>
    </form>
  );
}

export function ShareEstimate({ url, whatsappUrl }: { url: string; whatsappUrl: string | null }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {whatsappUrl && (
        <a href={whatsappUrl} target="_blank" rel="noreferrer" className="btn-primary btn-sm">
          Send on WhatsApp
        </a>
      )}
      <button
        type="button"
        className="btn-secondary btn-sm"
        onClick={async () => {
          await navigator.clipboard.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? "Link copied" : "Copy approval link"}
      </button>
    </div>
  );
}

export type PendingLine = { id: string; description: string; total: number };

export function DecisionForm({ jobId, estimateId, lines, customerName }: { jobId: string; estimateId: string; lines: PendingLine[]; customerName: string | null }) {
  const [state, action, pending] = useActionState<FormState, FormData>(recordDecisions, {});
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-secondary btn-sm self-start">
        <Icon name="check" size={18} />
        Record the customer&apos;s answer
      </button>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-4 rounded-xl border border-line-strong bg-canvas p-4">
      <input type="hidden" name="jobId" value={jobId} />
      <input type="hidden" name="estimateId" value={estimateId} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-link px-0" onClick={() => setChoice(Object.fromEntries(lines.map((l) => [l.id, "approved"])))}>
          Approve all
        </button>
      </div>
      <ul className="flex flex-col gap-3">
        {lines.map((l) => (
          <li key={l.id} className="flex flex-col gap-2 border-b border-line pb-3">
            <input type="hidden" name="lineId" value={l.id} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">{l.description}</span>
              <span className="num text-sm">{formatMoney(l.total)}</span>
            </div>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={`Answer for ${l.description}`}>
              {[
                ["approved", "Approved"],
                ["rejected", "Refused"],
              ].map(([value, label]) => (
                <label key={value} className={`chip min-h-11 cursor-pointer px-4 text-sm ${choice[l.id] === value ? (value === "approved" ? "bg-green-100 text-success-ink" : "bg-red-100 text-danger-ink") : "border border-line bg-surface text-ink-soft"}`}>
                  <input
                    type="radio"
                    name={`decision_${l.id}`}
                    value={value}
                    checked={choice[l.id] === value}
                    onChange={() => setChoice({ ...choice, [l.id]: value })}
                    className="sr-only"
                  />
                  {label}
                </label>
              ))}
            </div>
            {choice[l.id] === "rejected" && (
              <label className="label">
                Reason
                <input name={`reason_${l.id}`} className="field" placeholder="e.g. Will do next service" />
                <FieldError message={state.errors?.[`reason_${l.id}`]} />
              </label>
            )}
          </li>
        ))}
      </ul>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="label">
          Who answered
          <input name="approverName" defaultValue={customerName ?? ""} className="field" />
        </label>
        <label className="label">
          How
          <select name="channel" defaultValue="phone" className="field">
            <option value="phone">Phone call</option>
            <option value="in_person">In person</option>
            <option value="email">Email</option>
          </select>
          <FieldError message={state.errors?.channel} />
        </label>
      </div>
      <FormError state={state} />
      <div className="flex flex-wrap gap-2">
        <button disabled={pending} className="btn-primary btn-sm">{pending ? "Saving…" : "Save answer"}</button>
        <button type="button" onClick={() => setOpen(false)} className="btn-secondary btn-sm">Cancel</button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Invoice
// ---------------------------------------------------------------------------
export function InvoiceForm({
  jobId, customerId, billName, billGstin, billAddress,
}: { jobId: string; customerId: string | null; billName: string; billGstin: string; billAddress: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(issueInvoice, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="jobId" value={jobId} />
      {customerId && <input type="hidden" name="customerId" value={customerId} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="label">
          Bill to
          <input name="billName" defaultValue={billName} className="field" aria-invalid={!!state.errors?.billName} />
          <FieldError message={state.errors?.billName} />
        </label>
        <label className="label">
          Customer GSTIN <span className="font-normal text-muted">(for business customers)</span>
          <input name="billGstin" defaultValue={billGstin} className="field num uppercase" maxLength={15} aria-invalid={!!state.errors?.billGstin} />
          <FieldError message={state.errors?.billGstin} />
        </label>
        <label className="label sm:col-span-2">
          Billing address
          <input name="billAddress" defaultValue={billAddress} className="field" />
        </label>
        <label className="label sm:col-span-2">
          Note on the invoice <span className="font-normal text-muted">(optional)</span>
          <input name="notes" className="field" placeholder="e.g. Next service due at 70,000 km" />
        </label>
      </div>
      <FormError state={state} />
      <p className="text-sm text-muted">Creating the invoice gives it the next number and locks the work and parts above.</p>
      <button disabled={pending} className="btn-primary self-start">
        <Icon name="billing" size={20} />
        {pending ? "Creating…" : "Create GST invoice"}
      </button>
    </form>
  );
}

export function CancelInvoiceForm({ jobId, invoiceId }: { jobId: string; invoiceId: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(cancelInvoice, {});
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-link-danger self-start px-0">
        Cancel this invoice
      </button>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-4">
      <input type="hidden" name="jobId" value={jobId} />
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <label className="label">
        Why is it cancelled?
        <input name="reason" className="field" placeholder="e.g. Wrong GSTIN" />
        <FieldError message={state.errors?.reason} />
      </label>
      <p className="text-sm text-ink-soft">The invoice stays on record as cancelled, its number isn&apos;t reused, and parts go back into stock. Payments stay on the job card.</p>
      <FormError state={state} />
      <div className="flex flex-wrap gap-2">
        <button disabled={pending} className="btn btn-sm bg-danger text-white hover:bg-danger-ink">{pending ? "Cancelling…" : "Cancel invoice"}</button>
        <button type="button" onClick={() => setOpen(false)} className="btn-secondary btn-sm">Keep it</button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------
export function PaymentForm({ jobId, due }: { jobId: string; due: number }) {
  const [state, action, pending] = useActionState<FormState, FormData>(recordPayment, {});
  const [method, setMethod] = useState("upi");
  const formRef = useRef<HTMLFormElement>(null);
  const lastOk = useRef(state.ok);
  useEffect(() => {
    if (state.ok && state.ok !== lastOk.current) {
      lastOk.current = state.ok;
      formRef.current?.reset();
    }
  }, [state.ok]);
  return (
    <form ref={formRef} action={action} className="flex flex-col gap-3">
      <input type="hidden" name="jobId" value={jobId} />
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="label">
          Amount (₹)
          <input name="amount" inputMode="decimal" defaultValue={due > 0 ? due.toFixed(2) : ""} key={due} className="field num" aria-invalid={!!state.errors?.amount} />
          <FieldError message={state.errors?.amount} />
        </label>
        <label className="label">
          Paid by
          <select name="method" value={method} onChange={(e) => setMethod(e.target.value)} className="field">
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>
            ))}
          </select>
          <FieldError message={state.errors?.method} />
        </label>
        <label className="label">
          Date
          <input type="date" name="paidOn" defaultValue={todayInIndia()} max={todayInIndia()} className="field num" />
          <FieldError message={state.errors?.paidOn} />
        </label>
        {method !== "cash" && (
          <label className="label sm:col-span-3">
            {method === "cheque" ? "Cheque number" : method === "insurer" ? "Claim or settlement reference" : "UTR / transaction reference"}
            <input name="reference" className="field num" />
            <FieldError message={state.errors?.reference} />
          </label>
        )}
      </div>
      <FormError state={state} />
      <button disabled={pending} className="btn-primary self-start">{pending ? "Saving…" : "Record payment"}</button>
    </form>
  );
}
