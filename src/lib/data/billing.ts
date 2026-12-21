// Money for the home page. Runs as the signed-in user, so row-level security
// decides what comes back. Only Carage invoices and payments count; imported
// OKMechanic history stays out of the live numbers.
import { createClient } from "@/lib/supabase/server";
import { monthWindows, summarizeMoney, type MoneyInvoice, type MoneySummary } from "@/lib/billing/money";

type InvoiceRow = { id: string; invoice_date: string; total_amount: number; status: string; job_cards: { due_amount: number } | null };

/** Null when billing isn't set up in the database yet. */
export async function getMoneySummary(workshopId: string, today: string): Promise<MoneySummary | null> {
  const supabase = await createClient();
  const { lastStart } = monthWindows(today);
  const [recent, owing, payments] = await Promise.all([
    supabase
      .from("invoices")
      .select("id, invoice_date, total_amount, status, job_cards(due_amount)")
      .eq("workshop_id", workshopId)
      .eq("source", "carage")
      .eq("status", "issued")
      .gte("invoice_date", lastStart)
      .limit(5000),
    supabase
      .from("job_cards")
      .select("due_amount, invoices!inner(id, invoice_date, total_amount, status, source)")
      .eq("workshop_id", workshopId)
      .eq("source", "carage")
      .gt("due_amount", 0)
      .eq("invoices.status", "issued")
      .eq("invoices.source", "carage")
      .limit(5000),
    supabase
      .from("payments")
      .select("amount, method, paid_on")
      .eq("workshop_id", workshopId)
      .eq("source", "carage")
      .eq("paid_on", today)
      .limit(5000),
  ]);
  if (recent.error || owing.error || payments.error) return null;

  const byId = new Map<string, MoneyInvoice>();
  for (const r of (recent.data ?? []) as unknown as InvoiceRow[]) {
    byId.set(r.id, { invoiceDate: r.invoice_date, total: Number(r.total_amount), due: Number(r.job_cards?.due_amount ?? 0) });
  }
  for (const j of (owing.data ?? []) as unknown as { due_amount: number; invoices: { id: string; invoice_date: string; total_amount: number }[] }[]) {
    for (const i of j.invoices) byId.set(i.id, { invoiceDate: i.invoice_date, total: Number(i.total_amount), due: Number(j.due_amount) });
  }
  return summarizeMoney(
    [...byId.values()],
    (payments.data ?? []).map((p) => ({ paidOn: p.paid_on, amount: Number(p.amount), method: p.method })),
    today,
  );
}

/** Cars that are ready or delivered without a Carage invoice. */
export async function getNotInvoicedCount(workshopId: string): Promise<number> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("job_cards")
    .select("id, invoices(status, source)")
    .eq("workshop_id", workshopId)
    .eq("source", "carage")
    .in("status", ["ready", "delivered"])
    .limit(500);
  if (error) return 0;
  return ((data ?? []) as { invoices: { status: string; source: string }[] }[]).filter(
    (j) => !j.invoices.some((i) => i.status === "issued" && i.source === "carage"),
  ).length;
}
