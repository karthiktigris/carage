// Job card: estimates, work and parts, the GST invoice and payments.
import Link from "next/link";
import { Icon } from "@/components/icons";
import { can, type Role } from "@/lib/auth/roles";
import { formatMoney, invoiceTotals, isInterstate, normalizeGstin } from "@/lib/billing/gst";
import { PAYMENT_METHOD_LABELS } from "@/lib/billing/money";
import { formatDate, formatDateTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { removeLine, newEstimate, deletePayment } from "./actions";
import {
  AddLineForm,
  CancelInvoiceForm,
  DecisionForm,
  InvoiceForm,
  PaymentForm,
  SendEstimateButton,
  ShareEstimate,
} from "./billing-forms";

type Line = {
  id: string;
  line_type: "labour" | "part";
  description: string;
  item_code: string | null;
  hsn_code: string | null;
  qty: number;
  rate: number;
  discount_amount: number;
  tax_rate: number | null;
  price_includes_tax: boolean;
  taxable_value: number;
  tax_amount: number;
  total: number;
  estimate_line_id?: string | null;
};
type EstimateLine = Line & { status: "pending" | "approved" | "rejected"; refusal_reason: string | null; sort_order: number };
type Estimate = {
  id: string;
  version: number;
  status: string;
  share_token: string;
  sent_at: string | null;
  created_at: string;
  estimate_lines: EstimateLine[];
};
type Invoice = { id: string; invoice_no: string; invoice_date: string; total_amount: number; status: string; cancel_reason: string | null };
type Payment = { id: string; amount: number; method: string; reference: string | null; paid_on: string; source: string };

export type BillingJob = {
  id: string;
  workshopId: string;
  jobNo: string | null;
  status: string;
  source: string;
  registrationNo: string | null;
  customer: { id: string; name: string; phone: string | null; gstin: string | null; address: string | null } | null;
  supplierState: string | null;
  totalAmount: number;
  receivedAmount: number;
};

const ESTIMATE_STATUS: Record<string, { label: string; className: string }> = {
  draft: { label: "Draft", className: "bg-line text-ink-soft" },
  sent: { label: "Waiting for the customer", className: "bg-amber-100 text-amber-800" },
  approved: { label: "Approved", className: "bg-green-100 text-success-ink" },
  partially_approved: { label: "Partly approved", className: "bg-green-100 text-success-ink" },
  rejected: { label: "Refused", className: "bg-red-100 text-danger-ink" },
  superseded: { label: "Replaced", className: "bg-slate-100 text-muted" },
};

const LINE_STATUS: Record<string, { label: string; className: string }> = {
  pending: { label: "Waiting", className: "bg-amber-100 text-amber-800" },
  approved: { label: "Approved", className: "bg-green-100 text-success-ink" },
  rejected: { label: "Refused", className: "bg-red-100 text-danger-ink" },
};

const n = (v: unknown) => Number(v ?? 0);

export async function BillingSection({ job, role, origin }: { job: BillingJob; role: Role; origin: string }) {
  const supabase = await createClient();
  const showMoney = can(role, "billing.read");
  if (!showMoney) return <TechnicianWork jobId={job.id} />;

  const [linesRes, estimatesRes, invoicesRes, paymentsRes] = await Promise.all([
    supabase
      .from("job_card_lines")
      .select("id, line_type, description, item_code, hsn_code, qty, rate, discount_amount, tax_rate, price_includes_tax, taxable_value, tax_amount, total, estimate_line_id")
      .eq("job_card_id", job.id)
      .order("sort_order")
      .order("created_at"),
    supabase
      .from("estimates")
      .select("id, version, status, share_token, sent_at, created_at, estimate_lines(id, line_type, description, item_code, hsn_code, qty, rate, discount_amount, tax_rate, price_includes_tax, taxable_value, tax_amount, total, status, refusal_reason, sort_order)")
      .eq("job_card_id", job.id)
      .order("version", { ascending: false }),
    supabase
      .from("invoices")
      .select("id, invoice_no, invoice_date, total_amount, status, cancel_reason")
      .eq("job_card_id", job.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("payments")
      .select("id, amount, method, reference, paid_on, source")
      .eq("job_card_id", job.id)
      .order("paid_on")
      .order("created_at"),
  ]);
  const setupMissing = [linesRes, estimatesRes, invoicesRes].some((r) => r.error && /column|does not exist|schema cache/.test(r.error.message));
  if (setupMissing) {
    return (
      <p className="card border-amber-200 bg-amber-50 p-4 text-amber-900">
        Estimates and billing need the billing database update. Apply it in Supabase, then refresh this page.
      </p>
    );
  }

  const lines = (linesRes.data ?? []) as unknown as Line[];
  const estimates = ((estimatesRes.data ?? []) as unknown as Estimate[]).map((e) => ({
    ...e,
    estimate_lines: [...e.estimate_lines].sort((a, b) => a.sort_order - b.sort_order),
  }));
  const invoices = (invoicesRes.data ?? []) as unknown as Invoice[];
  const payments = (paymentsRes.data ?? []) as unknown as Payment[];
  const liveInvoice = invoices.find((i) => i.status === "issued") ?? null;
  const imported = job.source !== "carage";
  const locked = liveInvoice != null || imported;
  const hasDraft = estimates.some((e) => e.status === "draft");

  const buyerGstin = normalizeGstin(job.customer?.gstin);
  const totals = invoiceTotals(
    lines.map((l) => ({ taxable: n(l.taxable_value), tax: n(l.tax_amount), total: n(l.total) })),
    isInterstate(job.supplierState, buyerGstin),
  );
  const received = payments.reduce((s, p) => s + n(p.amount), 0);
  const billed = liveInvoice ? n(liveInvoice.total_amount) : imported ? job.totalAmount : 0;
  const due = Math.round((billed - received) * 100) / 100;

  return (
    <>
      {/* ------------------------------------------------------------ estimates */}
      {!imported && (
        <section className="card flex flex-col gap-4 p-5" aria-labelledby="estimate-heading">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="estimate-heading" className="text-lg font-semibold">Estimate</h2>
            {can(role, "estimates.write") && !hasDraft && !locked && (
              <form action={newEstimate}>
                <input type="hidden" name="jobId" value={job.id} />
                <button className="btn-secondary btn-sm">
                  <Icon name="plus" size={18} />
                  {estimates.length ? "Estimate for more work" : "Start an estimate"}
                </button>
              </form>
            )}
          </div>
          {!estimates.length && (
            <p className="text-muted">
              List the work and parts, send it to the customer on WhatsApp, and the lines they approve move onto the job card.
              Small jobs the customer has already agreed can go straight onto the job card below.
            </p>
          )}
          {estimates.map((e) => (
            <EstimateCard key={e.id} estimate={e} job={job} role={role} origin={origin} />
          ))}
        </section>
      )}

      {/* ------------------------------------------------------------ job lines */}
      <section className="card flex flex-col gap-4 p-5" aria-labelledby="lines-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="lines-heading" className="text-lg font-semibold">Work and parts to bill</h2>
          {liveInvoice && <span className="text-sm text-muted">Locked by invoice {liveInvoice.invoice_no}</span>}
        </div>
        {lines.length ? (
          <LinesTable lines={lines} jobId={job.id} target="job" canRemove={!locked && can(role, "jobs.write")} />
        ) : (
          <p className="text-muted">Nothing yet. Approved estimate lines appear here.</p>
        )}
        {lines.length > 0 && (
          <dl className="num ml-auto grid grid-cols-[auto_auto] gap-x-6 gap-y-1 text-right text-sm">
            <dt className="text-muted">Taxable value</dt>
            <dd>{formatMoney(totals.taxable)}</dd>
            {totals.igst > 0 ? (
              <>
                <dt className="text-muted">IGST</dt>
                <dd>{formatMoney(totals.igst)}</dd>
              </>
            ) : (
              <>
                <dt className="text-muted">CGST</dt>
                <dd>{formatMoney(totals.cgst)}</dd>
                <dt className="text-muted">SGST</dt>
                <dd>{formatMoney(totals.sgst)}</dd>
              </>
            )}
            {totals.roundOff !== 0 && (
              <>
                <dt className="text-muted">Round off</dt>
                <dd>{formatMoney(totals.roundOff)}</dd>
              </>
            )}
            <dt className="font-semibold">Total</dt>
            <dd className="text-lg font-semibold">{formatMoney(totals.total)}</dd>
          </dl>
        )}
        {!locked && can(role, "jobs.write") && <AddLineForm target="job" jobId={job.id} />}
      </section>

      {/* ------------------------------------------------------------ invoice */}
      <section className="card flex flex-col gap-4 p-5" aria-labelledby="invoice-heading">
        <h2 id="invoice-heading" className="text-lg font-semibold">GST invoice</h2>
        {imported ? (
          <p className="text-muted">Billed in OKMechanic{invoices[0] ? ` as ${invoices[0].invoice_no}` : ""}.</p>
        ) : liveInvoice ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col">
                <span className="num text-lg font-semibold">{liveInvoice.invoice_no}</span>
                <span className="text-sm text-muted">{formatDate(liveInvoice.invoice_date)} · <span className="num">{formatMoney(liveInvoice.total_amount)}</span></span>
              </div>
              <Link href={`/invoices/${liveInvoice.id}`} className="btn-primary btn-sm">
                <Icon name="billing" size={18} />
                Open and print
              </Link>
            </div>
            {can(role, "invoices.cancel") && <CancelInvoiceForm jobId={job.id} invoiceId={liveInvoice.id} />}
          </div>
        ) : !lines.length ? (
          <p className="text-muted">Add work or parts first.</p>
        ) : can(role, "invoices.write") ? (
          <InvoiceForm
            jobId={job.id}
            customerId={job.customer?.id ?? null}
            billName={job.customer?.name ?? ""}
            billGstin={job.customer?.gstin ?? ""}
            billAddress={job.customer?.address ?? ""}
          />
        ) : (
          <p className="text-muted">Ready to invoice. Accounts or a manager raises the GST invoice.</p>
        )}
        {invoices.filter((i) => i.status === "cancelled").map((i) => (
          <p key={i.id} className="text-sm text-muted">
            <Link href={`/invoices/${i.id}`} className="num underline">{i.invoice_no}</Link> was cancelled: {i.cancel_reason}
          </p>
        ))}
      </section>

      {/* ------------------------------------------------------------ payments */}
      <section className="card flex flex-col gap-4 p-5" aria-labelledby="payments-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="payments-heading" className="text-lg font-semibold">Payments</h2>
          <p className="num text-sm">
            Received <strong>{formatMoney(received)}</strong>
            {(billed > 0 || due !== 0) && (
              <>
                {" · "}
                {due > 0 ? <strong className="text-danger-ink">Due {formatMoney(due)}</strong> : due < 0 ? <strong>Advance {formatMoney(-due)}</strong> : <strong className="text-success-ink">Paid in full</strong>}
              </>
            )}
          </p>
        </div>
        {payments.length > 0 && (
          <ul className="divide-y divide-line">
            {payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="flex flex-col">
                  <span className="font-medium">{PAYMENT_METHOD_LABELS[p.method] ?? p.method}{p.reference && <span className="num font-normal text-muted"> · {p.reference}</span>}</span>
                  <span className="text-sm text-muted">{formatDate(p.paid_on)}</span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="num font-semibold">{formatMoney(p.amount)}</span>
                  {p.source === "carage" && can(role, "records.delete") && (
                    <form action={deletePayment}>
                      <input type="hidden" name="jobId" value={job.id} />
                      <input type="hidden" name="paymentId" value={p.id} />
                      <button className="btn-link-danger" aria-label={`Remove payment of ${formatMoney(p.amount)}`}>Remove</button>
                    </form>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
        {!imported && can(role, "payments.write") && (liveInvoice ? due > 0 : true) && (
          <>
            {!liveInvoice && <p className="text-sm text-muted">No invoice yet, so this is recorded as an advance.</p>}
            <PaymentForm jobId={job.id} due={liveInvoice ? due : 0} />
          </>
        )}
      </section>
    </>
  );
}

function EstimateCard({ estimate: e, job, role, origin }: { estimate: Estimate & { estimate_lines: EstimateLine[] }; job: BillingJob; role: Role; origin: string }) {
  const st = ESTIMATE_STATUS[e.status] ?? ESTIMATE_STATUS.draft;
  const total = e.estimate_lines.reduce((s, l) => s + n(l.total), 0);
  const approved = e.estimate_lines.filter((l) => l.status === "approved").reduce((s, l) => s + n(l.total), 0);
  const pending = e.estimate_lines.filter((l) => l.status === "pending");
  const url = `${origin}/approve/${e.share_token}`;
  const phone = job.customer?.phone;
  const message = `Hello ${job.customer?.name ?? ""}, the estimate for your car ${job.registrationNo ?? ""} (job ${job.jobNo ?? ""}) is ready: ${formatMoney(total)}. Please approve or decline each item here: ${url}`;
  const whatsappUrl = phone ? `https://wa.me/91${phone}?text=${encodeURIComponent(message)}` : null;

  return (
    <article className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">
          Estimate {e.version}
          {e.sent_at && <span className="font-normal text-muted"> · sent {formatDateTime(e.sent_at)}</span>}
        </h3>
        <span className={`chip ${st.className}`}>{st.label}</span>
      </div>
      {e.estimate_lines.length ? (
        <LinesTable lines={e.estimate_lines} jobId={job.id} target="estimate" canRemove={e.status === "draft" && can(role, "estimates.write")} showStatus={e.status !== "draft"} />
      ) : (
        <p className="text-muted">No lines yet.</p>
      )}
      <p className="num text-right text-sm">
        Estimate total <strong>{formatMoney(total)}</strong>
        {e.status !== "draft" && e.status !== "sent" && <> · approved <strong>{formatMoney(approved)}</strong></>}
      </p>
      {e.status === "draft" && can(role, "estimates.write") && (
        <>
          <AddLineForm target="estimate" jobId={job.id} estimateId={e.id} />
          {e.estimate_lines.length > 0 && <SendEstimateButton jobId={job.id} estimateId={e.id} />}
        </>
      )}
      {e.status === "sent" && (
        <div className="flex flex-col gap-3 border-t border-line pt-3">
          <p className="text-sm text-ink-soft">
            The customer can approve or decline each line from the link, without signing in. Or record their answer here if they told you in person or on the phone.
          </p>
          <ShareEstimate url={url} whatsappUrl={whatsappUrl} />
          {can(role, "approvals.record") && pending.length > 0 && (
            <DecisionForm
              jobId={job.id}
              estimateId={e.id}
              customerName={job.customer?.name ?? null}
              lines={pending.map((l) => ({ id: l.id, description: l.description, total: n(l.total) }))}
            />
          )}
        </div>
      )}
    </article>
  );
}

function LinesTable({
  lines, jobId, target, canRemove, showStatus = false,
}: { lines: (Line | EstimateLine)[]; jobId: string; target: "job" | "estimate"; canRemove: boolean; showStatus?: boolean }) {
  return (
    <div className="-mx-1 overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="border-b border-line text-left text-muted">
            <th scope="col" className="px-1 py-2 font-medium">Item</th>
            <th scope="col" className="px-1 py-2 text-right font-medium">Qty</th>
            <th scope="col" className="px-1 py-2 text-right font-medium">Price</th>
            <th scope="col" className="px-1 py-2 text-right font-medium">GST</th>
            <th scope="col" className="px-1 py-2 text-right font-medium">Amount</th>
            {(canRemove || showStatus) && <th scope="col" className="px-1 py-2"><span className="sr-only">Status</span></th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {lines.map((l) => {
            const status = "status" in l ? LINE_STATUS[l.status] : null;
            return (
              <tr key={l.id} className="align-top">
                <td className="px-1 py-2">
                  <span className="flex flex-col">
                    <span className="font-medium">{l.description}</span>
                    <span className="text-xs text-muted">
                      {l.line_type === "part" ? "Part" : "Labour"}
                      {l.hsn_code && <span className="num"> · {l.line_type === "part" ? "HSN" : "SAC"} {l.hsn_code}</span>}
                      {n(l.discount_amount) > 0 && <span className="num"> · less {formatMoney(l.discount_amount)}</span>}
                      {"refusal_reason" in l && l.refusal_reason && <> · {l.refusal_reason}</>}
                    </span>
                  </span>
                </td>
                <td className="num px-1 py-2 text-right">{n(l.qty)}</td>
                <td className="num px-1 py-2 text-right">
                  {formatMoney(l.rate)}
                  <span className="block text-xs text-muted">{l.price_includes_tax ? "incl. GST" : "+ GST"}</span>
                </td>
                <td className="num px-1 py-2 text-right">
                  {n(l.tax_rate)}%
                  <span className="block text-xs text-muted">{formatMoney(l.tax_amount)}</span>
                </td>
                <td className="num px-1 py-2 text-right font-semibold">{formatMoney(l.total)}</td>
                {(canRemove || showStatus) && (
                  <td className="px-1 py-2 text-right">
                    {showStatus && status && <span className={`chip ${status.className}`}>{status.label}</span>}
                    {canRemove && (
                      <form action={removeLine}>
                        <input type="hidden" name="jobId" value={jobId} />
                        <input type="hidden" name="target" value={target} />
                        <input type="hidden" name="lineId" value={l.id} />
                        <button className="btn-link-danger" aria-label={`Remove ${l.description}`}>
                          <Icon name="close" size={18} />
                        </button>
                      </form>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Technicians see what to do on the car, without prices. */
async function TechnicianWork({ jobId }: { jobId: string }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("job_card_lines")
    .select("id, line_type, description, qty")
    .eq("job_card_id", jobId)
    .order("sort_order");
  const lines = (data ?? []) as { id: string; line_type: string; description: string; qty: number }[];
  return (
    <section className="card flex flex-col gap-3 p-5">
      <h2 className="text-lg font-semibold">Work to do</h2>
      {lines.length ? (
        <ul className="divide-y divide-line">
          {lines.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-3 py-2">
              <span>{l.description}</span>
              <span className="num text-sm text-muted">{l.line_type === "part" ? `${n(l.qty)} ×` : ""}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted">No approved work yet.</p>
      )}
    </section>
  );
}
