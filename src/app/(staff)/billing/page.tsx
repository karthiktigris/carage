import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { JobStatusChip } from "@/components/status-chip";
import { requireActiveOutlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { formatMoney } from "@/lib/billing/gst";
import { formatDate, formatPlate, todayInIndia } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Billing · Carage" };

const VIEWS = { unpaid: "Unpaid", today: "Today", all: "All invoices" } as const;
type View = keyof typeof VIEWS;

type Props = { searchParams: Promise<{ view?: string }> };

export default function BillingPage(props: Props) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Billing {...props} />
    </Suspense>
  );
}

type InvoiceRow = {
  id: string; invoice_no: string; invoice_date: string; total_amount: number; status: string;
  bill_to_name: string | null; registration_no: string | null; job_card_id: string;
  job_cards: { due_amount: number; job_no: string | null } | null;
};

async function Billing({ searchParams }: Props) {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "billing.read")) notFound();
  const { view: viewParam } = await searchParams;
  const view: View = viewParam && viewParam in VIEWS ? (viewParam as View) : "unpaid";
  await io();
  const today = todayInIndia();
  const supabase = await createClient();

  let query = supabase
    .from("invoices")
    .select("id, invoice_no, invoice_date, total_amount, status, bill_to_name, registration_no, job_card_id, job_cards(due_amount, job_no)")
    .eq("workshop_id", active.workshopId)
    .eq("source", "carage")
    .order("invoice_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(200);
  if (view === "today") query = query.eq("invoice_date", today);
  if (view === "unpaid") query = query.eq("status", "issued");

  const [invoicesRes, readyRes] = await Promise.all([
    query,
    supabase
      .from("job_cards")
      .select("id, job_no, status, vehicles(registration_no), customers(name), invoices(id, status, source)")
      .eq("workshop_id", active.workshopId)
      .eq("source", "carage")
      .in("status", ["ready", "delivered"])
      .order("opened_at", { ascending: false })
      .limit(100),
  ]);

  if (invoicesRes.error && /column|does not exist|schema cache/.test(invoicesRes.error.message)) {
    return (
      <p className="card border-amber-200 bg-amber-50 p-4 text-amber-900">
        Billing needs the billing database update. Apply it in Supabase, then refresh this page.
      </p>
    );
  }
  let invoices = (invoicesRes.data ?? []) as unknown as InvoiceRow[];
  if (view === "unpaid") invoices = invoices.filter((i) => Number(i.job_cards?.due_amount ?? 0) > 0.005);
  const ready = ((readyRes.data ?? []) as unknown as {
    id: string; job_no: string | null; status: string;
    vehicles: { registration_no: string } | null; customers: { name: string } | null;
    invoices: { id: string; status: string; source: string }[];
  }[]).filter((j) => !j.invoices.some((i) => i.status === "issued" && i.source === "carage"));
  const dueTotal = invoices.reduce((s, i) => s + (i.status === "issued" ? Number(i.job_cards?.due_amount ?? 0) : 0), 0);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-[28px] leading-tight font-semibold">Billing</h1>
          <p className="text-muted">GST invoices raised in Carage, and cars waiting to be billed.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/parts" className="btn-secondary btn-sm">
            <Icon name="parts" size={18} />
            Parts and labour
          </Link>
          {can(active.role, "workshop.settings") && (
            <Link href="/billing/settings" className="btn-secondary btn-sm">Billing settings</Link>
          )}
        </div>
      </div>

      {ready.length > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby="ready-heading">
          <h2 id="ready-heading" className="text-xl font-semibold">Not invoiced yet</h2>
          <ul className="card divide-y divide-line">
            {ready.map((j) => (
              <li key={j.id}>
                <Link href={`/jobs/${j.id}#invoice-heading`} className="flex min-h-16 flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-canvas">
                  <span className="flex flex-col">
                    <span className="num font-semibold">{j.vehicles ? formatPlate(j.vehicles.registration_no) : j.job_no}</span>
                    <span className="text-sm text-muted">{[j.job_no, j.customers?.name].filter(Boolean).join(" · ")}</span>
                  </span>
                  <JobStatusChip status={j.status} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-3" aria-labelledby="invoices-heading">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="invoices-heading" className="text-xl font-semibold">Invoices</h2>
          <nav aria-label="Filter invoices">
            <ul className="flex flex-wrap gap-2">
              {(Object.keys(VIEWS) as View[]).map((v) => (
                <li key={v}>
                  <Link
                    href={v === "unpaid" ? "/billing" : `/billing?view=${v}`}
                    aria-current={v === view ? "page" : undefined}
                    className={`chip min-h-11 px-4 text-sm ${v === view ? "bg-navy text-white" : "border border-line bg-surface text-ink-soft hover:border-line-strong"}`}
                  >
                    {VIEWS[v]}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        {view === "unpaid" && invoices.length > 0 && (
          <p className="text-sm text-ink-soft">
            <span className="num font-semibold">{formatMoney(dueTotal)}</span> due on <span className="num">{invoices.length}</span> invoice{invoices.length === 1 ? "" : "s"}.
          </p>
        )}
        {invoices.length ? (
          <ul className="card divide-y divide-line">
            {invoices.map((i) => {
              const due = Number(i.job_cards?.due_amount ?? 0);
              return (
                <li key={i.id}>
                  <Link href={`/invoices/${i.id}`} className="flex min-h-16 flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-canvas">
                    <span className="flex flex-col">
                      <span className="num font-semibold">{i.invoice_no}</span>
                      <span className="text-sm text-muted">
                        {formatDate(i.invoice_date)}
                        {i.registration_no && <> · <span className="num">{formatPlate(i.registration_no)}</span></>}
                        {i.bill_to_name && <> · {i.bill_to_name}</>}
                      </span>
                    </span>
                    <span className="flex flex-col items-end">
                      <span className="num font-semibold">{formatMoney(i.total_amount)}</span>
                      {i.status === "cancelled" ? (
                        <span className="chip bg-slate-100 text-muted">Cancelled</span>
                      ) : due > 0.005 ? (
                        <span className="num text-sm font-medium text-danger-ink">Due {formatMoney(due)}</span>
                      ) : (
                        <span className="text-sm font-medium text-success-ink">Paid</span>
                      )}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="card p-4 text-ink-soft">{view === "unpaid" ? "Nothing is due." : "No invoices here yet."}</p>
        )}
      </section>

      <p className="text-sm text-muted">Dues here are from Carage invoices only. Old OKMechanic balances are left out.</p>
    </div>
  );
}
