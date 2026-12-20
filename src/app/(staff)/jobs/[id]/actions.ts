"use server";

import { revalidatePath } from "next/cache";
import { requireActiveOutlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { isGstin, normalizeGstin, parseAmount } from "@/lib/billing/gst";
import { PAYMENT_METHODS } from "@/lib/billing/money";
import { todayInIndia } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export type FormState = { error?: string; errors?: Record<string, string>; ok?: number };

function text(fd: FormData, key: string) {
  return String(fd.get(key) ?? "").trim();
}

/** Database messages people can act on. */
function friendly(message: string): string {
  if (/function public\.(issue_invoice|decide_estimate|cancel_invoice)|does not exist|schema cache/.test(message))
    return "Billing isn't switched on yet: the billing database update still needs to be applied in Supabase.";
  if (message.includes("row-level security")) return "Your role can't make this change.";
  return message;
}

function refresh(jobId: string) {
  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/dashboard");
  revalidatePath("/jobs");
  revalidatePath("/billing");
}

// ---------------------------------------------------------------------------
// Catalogue search (parts and labour masters)
// ---------------------------------------------------------------------------
export type CatalogItem = {
  kind: "part" | "labour";
  id: string;
  name: string;
  code: string | null;
  hsn: string | null;
  rate: number | null;
  taxRate: number | null;
  unit: string | null;
  stock: number | null;
};

export async function searchCatalog(query: string, kind: "part" | "labour"): Promise<CatalogItem[]> {
  const { active } = await requireActiveOutlet();
  const q = query.trim().replace(/[%_,()]/g, " ").trim();
  if (q.length < 2) return [];
  const supabase = await createClient();
  if (kind === "part") {
    const { data } = await supabase
      .from("parts")
      .select("id, name, item_code, hsn_code, sale_price, tax_rate, unit, stock_qty")
      .eq("workshop_id", active.workshopId)
      .eq("is_active", true)
      .or(`name.ilike.%${q}%,item_code.ilike.%${q}%,oem_part_no.ilike.%${q}%`)
      .order("name")
      .limit(12);
    return (data ?? []).map((p) => ({
      kind: "part", id: p.id, name: p.name, code: p.item_code, hsn: p.hsn_code,
      rate: p.sale_price == null ? null : Number(p.sale_price), taxRate: p.tax_rate == null ? null : Number(p.tax_rate),
      unit: p.unit, stock: Number(p.stock_qty),
    }));
  }
  const { data } = await supabase
    .from("labour_items")
    .select("id, name, operation_code, hsn_code, rate, tax_rate")
    .eq("workshop_id", active.workshopId)
    .eq("is_active", true)
    .ilike("name", `%${q}%`)
    .order("name")
    .limit(12);
  return (data ?? []).map((l) => ({
    kind: "labour", id: l.id, name: l.name, code: l.operation_code, hsn: l.hsn_code,
    rate: l.rate == null ? null : Number(l.rate), taxRate: l.tax_rate == null ? null : Number(l.tax_rate),
    unit: null, stock: null,
  }));
}

// ---------------------------------------------------------------------------
// Lines on the job card or on a draft estimate
// ---------------------------------------------------------------------------
export async function addLine(_prev: FormState, fd: FormData): Promise<FormState> {
  const { active } = await requireActiveOutlet();
  const target = text(fd, "target");
  const jobId = text(fd, "jobId");
  const estimateId = text(fd, "estimateId");
  if (target === "estimate" ? !can(active.role, "estimates.write") : !can(active.role, "jobs.write")) {
    return { error: "Your role can't add work or parts." };
  }

  const type = text(fd, "lineType") === "part" ? "part" : "labour";
  const errors: Record<string, string> = {};
  const description = text(fd, "description");
  if (!description) errors.description = "Describe the work or part.";
  const qty = parseAmount(text(fd, "qty"));
  if (qty == null || qty <= 0) errors.qty = "Enter a quantity above 0.";
  const rate = parseAmount(text(fd, "rate"));
  if (rate == null || rate < 0) errors.rate = "Enter the price.";
  const discountRaw = text(fd, "discount");
  const discount = discountRaw ? parseAmount(discountRaw) : 0;
  if (discount == null || discount < 0) errors.discount = "Enter the discount in rupees.";
  else if (qty != null && rate != null && discount > qty * rate) errors.discount = "The discount is more than the line amount.";
  const taxRate = parseAmount(text(fd, "taxRate"));
  if (taxRate == null || taxRate < 0 || taxRate > 40) errors.taxRate = "Choose the GST rate.";
  if (Object.keys(errors).length) return { errors };

  const masterId = text(fd, "masterId") || null;
  const row = {
    workshop_id: active.workshopId,
    line_type: type,
    part_id: type === "part" ? masterId : null,
    labour_item_id: type === "labour" ? masterId : null,
    description,
    item_code: text(fd, "itemCode") || null,
    hsn_code: text(fd, "hsn") || null,
    unit: text(fd, "unit") || null,
    qty,
    rate,
    discount_amount: discount,
    tax_rate: taxRate,
    price_includes_tax: fd.get("includesTax") === "on",
  };

  const supabase = await createClient();
  if (target === "estimate") {
    const { data: last } = await supabase
      .from("estimate_lines").select("sort_order").eq("estimate_id", estimateId).order("sort_order", { ascending: false }).limit(1);
    const { error } = await supabase.from("estimate_lines").insert({ ...row, estimate_id: estimateId, sort_order: (last?.[0]?.sort_order ?? 0) + 1 });
    if (error) return { error: friendly(error.message) };
  } else {
    const { data: last } = await supabase
      .from("job_card_lines").select("sort_order").eq("job_card_id", jobId).order("sort_order", { ascending: false }).limit(1);
    const { error } = await supabase.from("job_card_lines").insert({ ...row, job_card_id: jobId, sort_order: (last?.[0]?.sort_order ?? 0) + 1 });
    if (error) return { error: friendly(error.message) };
  }
  refresh(jobId);
  return { ok: Date.now() };
}

export async function removeLine(fd: FormData): Promise<void> {
  const { active } = await requireActiveOutlet();
  const jobId = text(fd, "jobId");
  const table = text(fd, "target") === "estimate" ? "estimate_lines" : "job_card_lines";
  if (!can(active.role, table === "estimate_lines" ? "estimates.write" : "jobs.write")) return;
  const supabase = await createClient();
  await supabase.from(table).delete().eq("id", text(fd, "lineId")).eq("workshop_id", active.workshopId);
  refresh(jobId);
}

// ---------------------------------------------------------------------------
// Estimates
// ---------------------------------------------------------------------------
export async function newEstimate(fd: FormData): Promise<void> {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "estimates.write")) return;
  const jobId = text(fd, "jobId");
  const supabase = await createClient();
  const { data: last } = await supabase
    .from("estimates").select("version, status").eq("job_card_id", jobId).order("version", { ascending: false }).limit(1);
  if (last?.[0]?.status === "draft") return; // one draft at a time
  await supabase.from("estimates").insert({ workshop_id: active.workshopId, job_card_id: jobId, version: (last?.[0]?.version ?? 0) + 1 });
  refresh(jobId);
}

export async function sendEstimate(_prev: FormState, fd: FormData): Promise<FormState> {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "estimates.write")) return { error: "Your role can't send estimates." };
  const jobId = text(fd, "jobId");
  const estimateId = text(fd, "estimateId");
  const supabase = await createClient();
  const { count } = await supabase.from("estimate_lines").select("id", { count: "exact", head: true }).eq("estimate_id", estimateId);
  if (!count) return { error: "Add at least one line before sending." };
  const { error } = await supabase
    .from("estimates").update({ status: "sent", sent_at: new Date().toISOString() })
    .eq("id", estimateId).eq("workshop_id", active.workshopId).eq("status", "draft");
  if (error) return { error: friendly(error.message) };
  // The car now waits on the customer.
  await supabase
    .from("job_cards").update({ status: "estimate_sent" })
    .eq("id", jobId).in("status", ["draft", "in_progress", "on_hold", "awaiting_parts", "reopened"]);
  refresh(jobId);
  return { ok: Date.now() };
}

export async function recordDecisions(_prev: FormState, fd: FormData): Promise<FormState> {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "approvals.record")) return { error: "Your role can't record approvals." };
  const jobId = text(fd, "jobId");
  const estimateId = text(fd, "estimateId");
  const lineIds = fd.getAll("lineId").map(String);
  const errors: Record<string, string> = {};
  const decisions = [];
  for (const id of lineIds) {
    const decision = text(fd, `decision_${id}`);
    if (decision !== "approved" && decision !== "rejected") continue;
    const reason = text(fd, `reason_${id}`);
    if (decision === "rejected" && !reason) errors[`reason_${id}`] = "Say why the customer refused this.";
    decisions.push({ line: id, decision, reason: reason || null });
  }
  if (!decisions.length) return { error: "Mark at least one line approved or refused." };
  const channel = text(fd, "channel");
  if (!["in_person", "phone", "email"].includes(channel)) errors.channel = "How did the customer answer?";
  if (Object.keys(errors).length) return { errors };

  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_estimate", {
    p_estimate: estimateId,
    p_decisions: decisions,
    p_approver_type: "customer",
    p_approver_name: text(fd, "approverName") || null,
    p_channel: channel,
  });
  if (error) return { error: friendly(error.message) };
  refresh(jobId);
  return { ok: Date.now() };
}

// ---------------------------------------------------------------------------
// Job status
// ---------------------------------------------------------------------------
const OFFICE_STATUSES = ["draft", "in_progress", "on_hold", "awaiting_parts", "ready", "delivered", "cancelled"];
const TECH_STATUSES = ["in_progress", "on_hold", "awaiting_parts", "ready"];

export async function setJobStatus(fd: FormData): Promise<void> {
  const { active } = await requireActiveOutlet();
  const jobId = text(fd, "jobId");
  const status = text(fd, "status");
  const allowed = can(active.role, "jobs.write") ? OFFICE_STATUSES : can(active.role, "jobs.updateAssignedStatus") ? TECH_STATUSES : [];
  if (!allowed.includes(status)) return;
  if (status === "cancelled" && !can(active.role, "records.delete")) return;
  const supabase = await createClient();
  const update: Record<string, unknown> = { status };
  if (status === "delivered") update.delivered_at = new Date().toISOString();
  await supabase.from("job_cards").update(update).eq("id", jobId).eq("workshop_id", active.workshopId);
  refresh(jobId);
}

// ---------------------------------------------------------------------------
// Invoices
// ---------------------------------------------------------------------------
export async function issueInvoice(_prev: FormState, fd: FormData): Promise<FormState> {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "invoices.write")) return { error: "Only the owner, managers and accounts can raise invoices." };
  const jobId = text(fd, "jobId");
  const gstin = normalizeGstin(text(fd, "billGstin"));
  if (gstin && !isGstin(gstin)) return { errors: { billGstin: "A GSTIN has 15 characters and starts with the 2-digit state code, like 33ABCDE1234F1Z5." } };
  const billName = text(fd, "billName");
  if (!billName) return { errors: { billName: "Enter who the bill is for." } };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("issue_invoice", {
    p_job: jobId,
    p_bill_name: billName,
    p_bill_gstin: gstin,
    p_bill_address: text(fd, "billAddress") || null,
    p_notes: text(fd, "notes") || null,
  });
  if (error) return { error: friendly(error.message) };
  // Keep the GSTIN and address on the customer for next time, where the role allows.
  const customerId = text(fd, "customerId");
  if (customerId && can(active.role, "customers.write")) {
    await supabase.from("customers").update({ gstin, address: text(fd, "billAddress") || null }).eq("id", customerId);
  }
  refresh(jobId);
  const row = Array.isArray(data) ? data[0] : data;
  if (row?.id) revalidatePath(`/invoices/${row.id}`);
  return { ok: Date.now() };
}

export async function cancelInvoice(_prev: FormState, fd: FormData): Promise<FormState> {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "invoices.cancel")) return { error: "Only the owner or a manager can cancel an invoice." };
  const reason = text(fd, "reason");
  if (!reason) return { errors: { reason: "Say why the invoice is cancelled." } };
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_invoice", { p_invoice: text(fd, "invoiceId"), p_reason: reason });
  if (error) return { error: friendly(error.message) };
  refresh(text(fd, "jobId"));
  revalidatePath(`/invoices/${text(fd, "invoiceId")}`);
  return { ok: Date.now() };
}

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------
export async function recordPayment(_prev: FormState, fd: FormData): Promise<FormState> {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "payments.write")) return { error: "Your role can't record payments." };
  const jobId = text(fd, "jobId");
  const errors: Record<string, string> = {};
  const amount = parseAmount(text(fd, "amount"));
  if (amount == null || amount <= 0) errors.amount = "Enter the amount received.";
  const method = text(fd, "method");
  if (!(PAYMENT_METHODS as readonly string[]).includes(method)) errors.method = "Choose how they paid.";
  const paidOn = text(fd, "paidOn") || todayInIndia();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn) || paidOn > todayInIndia()) errors.paidOn = "Enter today or an earlier date.";
  const reference = text(fd, "reference");
  if ((method === "upi" || method === "bank_transfer" || method === "cheque") && !reference) {
    errors.reference = method === "cheque" ? "Enter the cheque number." : "Enter the UTR or transaction reference.";
  }

  const supabase = await createClient();
  const { data: job } = await supabase.from("job_cards").select("total_amount, received_amount").eq("id", jobId).maybeSingle();
  if (!job) return { error: "Job card not found." };
  const { count: invoiced } = await supabase
    .from("invoices").select("id", { count: "exact", head: true }).eq("job_card_id", jobId).eq("source", "carage").eq("status", "issued");
  const due = Number(job.total_amount) - Number(job.received_amount);
  if (invoiced && amount != null && amount > due + 0.005) errors.amount = `Only ₹${due.toFixed(2)} is due on this invoice.`;
  if (Object.keys(errors).length) return { errors };

  const { error } = await supabase.from("payments").insert({
    workshop_id: active.workshopId,
    job_card_id: jobId,
    amount,
    method,
    reference: reference || null,
    paid_on: paidOn,
    note: text(fd, "note") || null,
  });
  if (error) return { error: friendly(error.message) };
  refresh(jobId);
  return { ok: Date.now() };
}

export async function deletePayment(fd: FormData): Promise<void> {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "records.delete")) return;
  const supabase = await createClient();
  await supabase.from("payments").delete().eq("id", text(fd, "paymentId")).eq("workshop_id", active.workshopId).eq("source", "carage");
  refresh(text(fd, "jobId"));
}
