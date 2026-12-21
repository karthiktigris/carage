import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { requireActiveOutlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { formatMoney, rupeesInWords, stateLabel } from "@/lib/billing/gst";
import { PAYMENT_METHOD_LABELS } from "@/lib/billing/money";
import { formatDate, formatKm, formatPlate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { PrintButton } from "./print-button";

export const metadata: Metadata = { title: "Invoice · Carage" };

type Props = { params: Promise<{ id: string }> };

export default function InvoicePage(props: Props) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <InvoiceView {...props} />
    </Suspense>
  );
}

type InvoiceRow = {
  id: string; job_card_id: string; invoice_no: string; invoice_date: string; status: string; source: string;
  bill_to_name: string | null; bill_to_gstin: string | null; bill_to_address: string | null; bill_to_phone: string | null;
  registration_no: string | null; vehicle_name: string | null; vin: string | null; odometer_km: number | null;
  supplier_state: string | null; place_of_supply: string | null;
  taxable_amount: number; cgst_amount: number; sgst_amount: number; igst_amount: number; tax_amount: number;
  round_off: number; total_amount: number; notes: string | null; cancel_reason: string | null; cancelled_at: string | null;
  job_cards: { job_no: string | null; received_amount: number; total_amount: number } | null;
  invoice_lines: {
    id: string; sort_order: number; line_type: string; description: string; hsn_code: string | null; qty: number; unit: string | null;
    rate: number; price_includes_tax: boolean; discount_amount: number; taxable_value: number; tax_rate: number;
    cgst_amount: number; sgst_amount: number; igst_amount: number; total: number;
  }[];
  payments: { id: string; amount: number; method: string; reference: string | null; paid_on: string }[];
};

const n = (v: unknown) => Number(v ?? 0);

async function InvoiceView({ params }: Props) {
  const { id } = await params;
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "billing.read")) notFound();
  const supabase = await createClient();
  const [{ data, error }, { data: outlet }] = await Promise.all([
    supabase
      .from("invoices")
      .select("*, job_cards(job_no, received_amount, total_amount), invoice_lines(*), payments(id, amount, method, reference, paid_on)")
      .eq("id", id)
      .eq("workshop_id", active.workshopId)
      .maybeSingle(),
    supabase
      .from("workshops")
      .select("name, legal_name, gstin, phone, email, address, city, state, pincode, upi_id, bank_details, invoice_terms")
      .eq("id", active.workshopId)
      .maybeSingle(),
  ]);
  if (error && error.code !== "22P02") throw new Error(error.message);
  if (!data || !outlet) notFound();
  const inv = data as unknown as InvoiceRow;
  if (inv.source !== "carage") {
    return (
      <section className="card flex flex-col gap-3 p-6">
        <h1 className="text-2xl font-semibold">Invoice {inv.invoice_no}</h1>
        <p className="text-muted">This bill was raised in OKMechanic. Its lines are on the <Link className="text-primary underline" href={`/jobs/${inv.job_card_id}`}>job card</Link>.</p>
      </section>
    );
  }
  const lines = [...inv.invoice_lines].sort((a, b) => a.sort_order - b.sort_order);
  const interstate = n(inv.igst_amount) > 0 || (inv.place_of_supply != null && inv.place_of_supply !== inv.supplier_state);
  const cancelled = inv.status === "cancelled";
  const received = inv.payments.reduce((s, p) => s + n(p.amount), 0);
  const due = Math.round((n(inv.total_amount) - received) * 100) / 100;

  // Tax summary by HSN/SAC and rate, as GST invoices show it.
  const summary = new Map<string, { hsn: string; rate: number; taxable: number; cgst: number; sgst: number; igst: number }>();
  for (const l of lines) {
    const key = `${l.hsn_code ?? "-"}|${n(l.tax_rate)}`;
    const row = summary.get(key) ?? { hsn: l.hsn_code ?? "", rate: n(l.tax_rate), taxable: 0, cgst: 0, sgst: 0, igst: 0 };
    row.taxable += n(l.taxable_value);
    row.cgst += n(l.cgst_amount);
    row.sgst += n(l.sgst_amount);
    row.igst += n(l.igst_amount);
    summary.set(key, row);
  }
  const address = [outlet.address, outlet.city, outlet.state, outlet.pincode].filter(Boolean).join(", ");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/jobs/${inv.job_card_id}`} className="btn-link px-0">
          <Icon name="arrowLeft" size={18} />
          Back to job card {inv.job_cards?.job_no}
        </Link>
        {!cancelled && <PrintButton />}
      </div>
      {!outlet.gstin && (
        <p className="card border-amber-200 bg-amber-50 p-4 text-amber-900 print:hidden">
          The outlet&apos;s GSTIN isn&apos;t set, so this can&apos;t be used as a tax invoice yet.
          {can(active.role, "workshop.settings") ? <> Add it in <Link href="/billing/settings" className="underline">billing settings</Link>.</> : " Ask the owner to add it in billing settings."}
        </p>
      )}

      <article className="card relative flex flex-col gap-5 p-6 text-[13px] leading-snug print:border-0 print:p-0 sm:p-8">
        {cancelled && (
          <p className="rounded-[10px] border border-red-300 bg-red-50 p-3 text-base font-semibold text-danger-ink">
            Cancelled on {formatDate(inv.cancelled_at)}: {inv.cancel_reason}
          </p>
        )}
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line-strong pb-4">
          <div className="flex flex-col gap-0.5">
            <h1 className="text-xl font-bold">{outlet.legal_name || outlet.name}</h1>
            {address && <p>{address}</p>}
            {(outlet.phone || outlet.email) && <p>{[outlet.phone, outlet.email].filter(Boolean).join(" · ")}</p>}
            {outlet.gstin && <p className="num font-semibold">GSTIN {outlet.gstin}</p>}
          </div>
          <div className="flex flex-col items-end gap-0.5 text-right">
            <p className="text-lg font-bold tracking-wide uppercase">Tax invoice</p>
            <p className="num text-base font-semibold">{inv.invoice_no}</p>
            <p>Date {formatDate(inv.invoice_date)}</p>
            {inv.job_cards?.job_no && <p className="num">Job card {inv.job_cards.job_no}</p>}
          </div>
        </header>

        <section className="grid gap-4 sm:grid-cols-2 print:grid-cols-2">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-xs font-semibold tracking-wider text-muted uppercase">Bill to</h2>
            <p className="text-sm font-semibold">{inv.bill_to_name}</p>
            {inv.bill_to_address && <p>{inv.bill_to_address}</p>}
            {inv.bill_to_phone && <p className="num">{inv.bill_to_phone}</p>}
            {inv.bill_to_gstin && <p className="num font-semibold">GSTIN {inv.bill_to_gstin}</p>}
            <p>Place of supply: {stateLabel(inv.place_of_supply) || "Same as supplier"}</p>
          </div>
          <div className="flex flex-col gap-0.5">
            <h2 className="text-xs font-semibold tracking-wider text-muted uppercase">Vehicle</h2>
            {inv.registration_no && <p className="num text-sm font-semibold">{formatPlate(inv.registration_no)}</p>}
            {inv.vehicle_name && <p>{inv.vehicle_name}</p>}
            {inv.vin && <p className="num">VIN {inv.vin}</p>}
            {inv.odometer_km != null && <p className="num">Odometer {formatKm(inv.odometer_km)}</p>}
          </div>
        </section>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse">
            <thead>
              <tr className="border-y border-line-strong text-left">
                <th scope="col" className="py-1.5 pr-2">#</th>
                <th scope="col" className="py-1.5 pr-2">Description</th>
                <th scope="col" className="py-1.5 pr-2">HSN/SAC</th>
                <th scope="col" className="py-1.5 pr-2 text-right">Qty</th>
                <th scope="col" className="py-1.5 pr-2 text-right">Rate</th>
                <th scope="col" className="py-1.5 pr-2 text-right">Disc.</th>
                <th scope="col" className="py-1.5 pr-2 text-right">Taxable</th>
                <th scope="col" className="py-1.5 pr-2 text-right">GST</th>
                <th scope="col" className="py-1.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={l.id} className="border-b border-line align-top">
                  <td className="num py-1.5 pr-2">{i + 1}</td>
                  <td className="py-1.5 pr-2">
                    {l.description}
                    <span className="block text-xs text-muted">{l.line_type === "part" ? "Part" : "Labour"}{l.price_includes_tax ? ", rate incl. GST" : ""}</span>
                  </td>
                  <td className="num py-1.5 pr-2">{l.hsn_code}</td>
                  <td className="num py-1.5 pr-2 text-right">{n(l.qty)}{l.unit && l.unit !== "UNT" ? ` ${l.unit}` : ""}</td>
                  <td className="num py-1.5 pr-2 text-right">{formatMoney(l.rate)}</td>
                  <td className="num py-1.5 pr-2 text-right">{n(l.discount_amount) ? formatMoney(l.discount_amount) : ""}</td>
                  <td className="num py-1.5 pr-2 text-right">{formatMoney(l.taxable_value)}</td>
                  <td className="num py-1.5 pr-2 text-right">{n(l.tax_rate)}%</td>
                  <td className="num py-1.5 text-right">{formatMoney(l.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <section className="grid gap-6 sm:grid-cols-[1fr_auto] print:grid-cols-[1fr_auto]">
          <table className="h-fit w-full border-collapse text-xs">
            <caption className="pb-1 text-left text-xs font-semibold tracking-wider text-muted uppercase">Tax summary</caption>
            <thead>
              <tr className="border-y border-line text-left">
                <th scope="col" className="py-1 pr-2">HSN/SAC</th>
                <th scope="col" className="py-1 pr-2 text-right">Taxable</th>
                {interstate ? (
                  <th scope="col" className="py-1 pr-2 text-right">IGST</th>
                ) : (
                  <>
                    <th scope="col" className="py-1 pr-2 text-right">CGST</th>
                    <th scope="col" className="py-1 pr-2 text-right">SGST</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {[...summary.values()].map((r) => (
                <tr key={`${r.hsn}|${r.rate}`} className="border-b border-line">
                  <td className="num py-1 pr-2">{r.hsn || "-"}</td>
                  <td className="num py-1 pr-2 text-right">{formatMoney(r.taxable)}</td>
                  {interstate ? (
                    <td className="num py-1 pr-2 text-right">{formatMoney(r.igst)} <span className="text-muted">@{r.rate}%</span></td>
                  ) : (
                    <>
                      <td className="num py-1 pr-2 text-right">{formatMoney(r.cgst)} <span className="text-muted">@{r.rate / 2}%</span></td>
                      <td className="num py-1 pr-2 text-right">{formatMoney(r.sgst)} <span className="text-muted">@{r.rate / 2}%</span></td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>

          <dl className="num grid h-fit min-w-60 grid-cols-[auto_auto] gap-x-6 gap-y-1 text-right">
            <dt>Taxable value</dt>
            <dd>{formatMoney(inv.taxable_amount)}</dd>
            {interstate ? (
              <>
                <dt>IGST</dt>
                <dd>{formatMoney(inv.igst_amount)}</dd>
              </>
            ) : (
              <>
                <dt>CGST</dt>
                <dd>{formatMoney(inv.cgst_amount)}</dd>
                <dt>SGST</dt>
                <dd>{formatMoney(inv.sgst_amount)}</dd>
              </>
            )}
            <dt>Round off</dt>
            <dd>{formatMoney(inv.round_off)}</dd>
            <dt className="border-t border-line-strong pt-1 text-base font-bold">Total</dt>
            <dd className="border-t border-line-strong pt-1 text-base font-bold">{formatMoney(inv.total_amount)}</dd>
            {received > 0 && (
              <>
                <dt>Received</dt>
                <dd>{formatMoney(received)}</dd>
                <dt className="font-semibold">{due > 0 ? "Balance due" : "Balance"}</dt>
                <dd className="font-semibold">{formatMoney(Math.max(due, 0))}</dd>
              </>
            )}
          </dl>
        </section>

        <p className="font-semibold">{rupeesInWords(n(inv.total_amount))}</p>

        {inv.payments.length > 0 && (
          <p className="text-xs text-muted">
            Payments: {inv.payments.map((p) => `${formatMoney(p.amount)} by ${PAYMENT_METHOD_LABELS[p.method] ?? p.method}${p.reference ? ` (${p.reference})` : ""} on ${formatDate(p.paid_on)}`).join("; ")}
          </p>
        )}
        {inv.notes && <p>{inv.notes}</p>}

        <footer className="flex flex-wrap items-end justify-between gap-6 border-t border-line-strong pt-4">
          <div className="flex max-w-md flex-col gap-1 text-xs">
            {outlet.upi_id && <p className="num">UPI: {outlet.upi_id}</p>}
            {outlet.bank_details && <p className="whitespace-pre-line">{outlet.bank_details}</p>}
            {outlet.invoice_terms && <p className="whitespace-pre-line text-muted">{outlet.invoice_terms}</p>}
          </div>
          <div className="flex flex-col items-center gap-10 text-xs">
            <span>For {outlet.legal_name || outlet.name}</span>
            <span className="border-t border-ink px-6 pt-1">Authorised signatory</span>
          </div>
        </footer>
      </article>
    </div>
  );
}
