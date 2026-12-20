// Writes an ImportPlan to PostgreSQL in one transaction. Re-running is safe:
// masters, customers, vehicles and job cards are upserted on their legacy
// reference; imported lines, invoices and payments are replaced.

import type { PoolClient } from "pg";
import type { ImportPlan } from "./transform";

const SOURCE = "okmechanic";
const CHUNK = 500;

type Col = [name: string, pgType: string];

/**
 * Bulk upsert via jsonb_to_recordset: one parameter per chunk, so ~30k rows
 * take a few dozen round trips instead of thousands.
 */
async function bulk(
  db: PoolClient,
  table: string,
  cols: Col[],
  rows: Record<string, unknown>[],
  opts: { conflict?: string; update?: string[]; returning?: string } = {},
): Promise<Record<string, string>[]> {
  const out: Record<string, string>[] = [];
  const names = cols.map(([n]) => n).join(", ");
  const recordDef = cols.map(([n, t]) => `${n} ${t}`).join(", ");
  let onConflict = "";
  if (opts.conflict) {
    onConflict = opts.update?.length
      ? `on conflict ${opts.conflict} do update set ${opts.update.map((c) => `${c} = excluded.${c}`).join(", ")}`
      : `on conflict ${opts.conflict} do nothing`;
  }
  const returning = opts.returning ? `returning ${opts.returning}` : "";
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    const res = await db.query(
      `insert into public.${table} (${names})
       select ${names} from jsonb_to_recordset($1::jsonb) as x(${recordDef})
       ${onConflict} ${returning}`,
      [JSON.stringify(chunk)],
    );
    out.push(...res.rows);
  }
  return out;
}

const toMap = (rows: Record<string, string>[], key = "legacy_ref", value = "id") =>
  new Map(rows.map((r) => [r[key], r[value]]));

export interface LoadOptions {
  workshopSlug: string;
  workshopName: string;
  fileChecksums: Record<string, string>;
}

export async function load(db: PoolClient, plan: ImportPlan, opts: LoadOptions) {
  const counts: Record<string, number> = {};

  // ------------------------------------------------------------ workshop and run
  const ws = await db.query(
    `insert into public.workshops (slug, name) values ($1, $2)
     on conflict (slug) do update set slug = excluded.slug
     returning id`,
    [opts.workshopSlug, opts.workshopName],
  );
  const workshopId: string = ws.rows[0].id;
  const run = await db.query(
    `insert into public.import_runs (workshop_id, source, file_checksums) values ($1, $2, $3) returning id`,
    [workshopId, SOURCE, JSON.stringify(opts.fileChecksums)],
  );
  const runId: string = run.rows[0].id;
  const wid = <T extends object>(rows: T[]) => rows.map((r) => ({ workshop_id: workshopId, source: SOURCE, ...r }));

  // ------------------------------------------------------------ vehicle catalogue
  const makes = toMap((await db.query(`select id, name from public.vehicle_makes`)).rows, "name", "id");
  const modelPairs = new Map<string, { make_id: string; name: string }>();
  for (const v of plan.vehicles) {
    if (v.make && v.model) {
      const make_id = makes.get(v.make)!;
      modelPairs.set(`${make_id}|${v.model}`, { make_id, name: v.model });
    }
  }
  await bulk(db, "vehicle_models", [["make_id", "uuid"], ["name", "text"], ["is_verified", "boolean"]],
    [...modelPairs.values()].map((m) => ({ ...m, is_verified: false })),
    { conflict: "(make_id, name)" });
  const models = new Map(
    (await db.query(`select id, make_id, name from public.vehicle_models`)).rows.map((r) => [`${r.make_id}|${r.name}`, r.id as string]),
  );

  // ------------------------------------------------------------ masters
  const partIds = toMap(await bulk(db, "parts",
    [["workshop_id", "uuid"], ["source", "record_source"], ["legacy_ref", "text"], ["name", "text"], ["item_code", "text"],
     ["category", "text"], ["hsn_code", "text"], ["tax_rate", "numeric"], ["purchase_price", "numeric"], ["sale_price", "numeric"],
     ["unit", "text"], ["brand", "text"], ["description", "text"], ["location", "text"], ["stock_qty", "numeric"], ["low_stock_qty", "numeric"]],
    wid(plan.parts.map((p) => ({
      legacy_ref: p.legacyRef, name: p.name, item_code: p.itemCode, category: p.category, hsn_code: p.hsnCode,
      tax_rate: p.taxRate, purchase_price: p.purchasePrice, sale_price: p.salePrice, unit: p.unit, brand: p.brand,
      description: p.description, location: p.location, stock_qty: p.stockQty, low_stock_qty: p.lowStockQty,
    }))),
    { conflict: "(workshop_id, source, legacy_ref)",
      update: ["name", "item_code", "category", "hsn_code", "tax_rate", "purchase_price", "sale_price", "unit", "brand", "description", "location", "stock_qty", "low_stock_qty"],
      returning: "id, legacy_ref" }));
  counts.parts = partIds.size;

  const labourIds = toMap(await bulk(db, "labour_items",
    [["workshop_id", "uuid"], ["source", "record_source"], ["legacy_ref", "text"], ["name", "text"], ["operation_code", "text"],
     ["hsn_code", "text"], ["tax_rate", "numeric"], ["rate", "numeric"]],
    wid(plan.labour.map((l) => ({
      legacy_ref: l.legacyRef, name: l.name, operation_code: l.operationCode, hsn_code: l.hsnCode, tax_rate: l.taxRate, rate: l.rate,
    }))),
    { conflict: "(workshop_id, source, legacy_ref)", update: ["name", "operation_code", "hsn_code", "tax_rate", "rate"], returning: "id, legacy_ref" }));
  counts.labour_items = labourIds.size;

  // ------------------------------------------------------------ customers
  // A customer already created in Carage with the same phone is reused, not overwritten.
  const existingByPhone = toMap(
    (await db.query(`select id, phone from public.customers where workshop_id = $1 and phone is not null and source <> $2`, [workshopId, SOURCE])).rows,
    "phone", "id");
  const customerIds = new Map<string, string>();
  const newCustomers = plan.customers.filter((c) => {
    const existing = c.phone ? existingByPhone.get(c.phone) : undefined;
    if (existing) customerIds.set(c.legacyRef, existing);
    return !existing;
  });
  for (const [k, v] of toMap(await bulk(db, "customers",
    [["workshop_id", "uuid"], ["source", "record_source"], ["legacy_ref", "text"], ["customer_type", "customer_type"], ["name", "text"],
     ["company_name", "text"], ["phone", "text"], ["phone_raw", "text"], ["email", "extensions.citext"], ["address", "text"], ["gstin", "text"]],
    wid(newCustomers.map((c) => ({
      legacy_ref: c.legacyRef, customer_type: c.type, name: c.name, company_name: c.companyName, phone: c.phone,
      phone_raw: c.phoneRaw, email: c.email, address: c.address, gstin: c.gstin,
    }))),
    { conflict: "(workshop_id, source, legacy_ref)",
      update: ["customer_type", "name", "company_name", "phone", "phone_raw", "email", "address", "gstin"],
      returning: "id, legacy_ref" }))) customerIds.set(k, v);
  counts.customers = customerIds.size;

  // ------------------------------------------------------------ vehicles
  const existingByReg = toMap(
    (await db.query(`select id, registration_no from public.vehicles where workshop_id = $1 and source <> $2`, [workshopId, SOURCE])).rows,
    "registration_no", "id");
  const vehicleIds = new Map<string, string>();
  const newVehicles = plan.vehicles.filter((v) => {
    const existing = existingByReg.get(v.registrationNo);
    if (existing) vehicleIds.set(v.legacyRef, existing);
    return !existing;
  });
  for (const [k, v] of toMap(await bulk(db, "vehicles",
    [["workshop_id", "uuid"], ["source", "record_source"], ["legacy_ref", "text"], ["customer_id", "uuid"], ["registration_no", "text"],
     ["registration_raw", "text"], ["vin_status", "vin_status"], ["make_id", "uuid"], ["model_id", "uuid"], ["make_text", "text"],
     ["model_text", "text"], ["fuel_type", "fuel_type"], ["odometer_km", "integer"], ["odometer_recorded_on", "date"],
     ["next_service_due_on", "date"], ["needs_review", "boolean"], ["review_notes", "text"]],
    wid(newVehicles.map((v) => {
      const makeId = v.make ? makes.get(v.make) ?? null : null;
      return {
        legacy_ref: v.legacyRef,
        customer_id: v.customerRef ? customerIds.get(v.customerRef) ?? null : null,
        registration_no: v.registrationNo,
        registration_raw: v.registrationRaw,
        vin_status: "pending",
        make_id: makeId,
        model_id: makeId && v.model ? models.get(`${makeId}|${v.model}`) ?? null : null,
        make_text: v.makeText,
        model_text: v.modelText,
        fuel_type: v.fuelType,
        odometer_km: v.odometerKm,
        odometer_recorded_on: v.odometerOn,
        next_service_due_on: v.nextServiceDueOn,
        needs_review: v.needsReview,
        review_notes: v.reviewNotes,
      };
    })),
    // Re-imports never touch the VIN an advisor has captured since.
    { conflict: "(workshop_id, source, legacy_ref)",
      update: ["customer_id", "registration_raw", "make_id", "model_id", "make_text", "model_text", "fuel_type", "odometer_km",
               "odometer_recorded_on", "next_service_due_on", "needs_review", "review_notes"],
      returning: "id, legacy_ref" }))) vehicleIds.set(k, v);
  counts.vehicles = vehicleIds.size;

  // ------------------------------------------------------------ job cards
  // Imported lines, invoices and payments are rebuilt each run.
  for (const t of ["payments", "invoices", "job_card_lines"]) {
    const res = await db.query(`delete from public.${t} where workshop_id = $1 and source = $2`, [workshopId, SOURCE]);
    counts[`${t}_replaced`] = res.rowCount ?? 0;
  }

  const jobIds = toMap(await bulk(db, "job_cards",
    [["workshop_id", "uuid"], ["source", "record_source"], ["legacy_ref", "text"], ["job_no", "text"], ["customer_id", "uuid"],
     ["vehicle_id", "uuid"], ["status", "job_status"], ["opened_at", "timestamptz"], ["odometer_km", "integer"],
     ["total_amount", "numeric"], ["received_amount", "numeric"], ["legacy_payload", "jsonb"]],
    wid(plan.jobCards.map((j) => ({
      legacy_ref: j.legacyRef,
      job_no: j.jobNo,
      customer_id: customerIds.get(j.customerRef),
      vehicle_id: vehicleIds.get(j.vehicleRef),
      status: j.status,
      opened_at: `${j.openedOn}T00:00:00+05:30`,
      odometer_km: j.odometerKm,
      total_amount: j.totalAmount,
      received_amount: j.receivedAmount,
      legacy_payload: j.payload,
    }))),
    { conflict: "(workshop_id, source, legacy_ref)",
      update: ["job_no", "customer_id", "vehicle_id", "status", "opened_at", "odometer_km", "total_amount", "received_amount", "legacy_payload"],
      returning: "id, legacy_ref" }));
  counts.job_cards = jobIds.size;

  const invoiceRows = await bulk(db, "invoices",
    [["workshop_id", "uuid"], ["source", "record_source"], ["job_card_id", "uuid"], ["invoice_no", "text"], ["invoice_date", "date"], ["total_amount", "numeric"]],
    wid(plan.invoices.map((i) => ({ job_card_id: jobIds.get(i.jobRef), invoice_no: i.invoiceNo, invoice_date: i.invoiceDate, total_amount: i.totalAmount }))),
    { returning: "id, invoice_no || '|' || invoice_date::text as key" });
  const invoiceIds = toMap(invoiceRows, "key", "id");
  counts.invoices = invoiceRows.length;

  counts.payments = (await bulk(db, "payments",
    [["workshop_id", "uuid"], ["source", "record_source"], ["job_card_id", "uuid"], ["invoice_id", "uuid"], ["amount", "numeric"],
     ["method", "payment_method"], ["paid_on", "date"]],
    wid(plan.payments.map((p) => ({
      job_card_id: jobIds.get(p.jobRef),
      invoice_id: p.invoiceKey ? invoiceIds.get(p.invoiceKey) ?? null : null,
      amount: p.amount,
      method: "legacy_import",
      paid_on: p.paidOn,
    }))),
    { returning: "id" })).length;

  counts.job_card_lines = (await bulk(db, "job_card_lines",
    [["workshop_id", "uuid"], ["source", "record_source"], ["job_card_id", "uuid"], ["line_type", "line_type"], ["labour_item_id", "uuid"],
     ["part_id", "uuid"], ["description", "text"], ["item_code", "text"], ["hsn_code", "text"], ["qty", "numeric"], ["unit", "text"],
     ["rate", "numeric"], ["discount_amount", "numeric"], ["taxable_value", "numeric"], ["tax_rate", "numeric"], ["tax_amount", "numeric"],
     ["total", "numeric"], ["invoice_no", "text"], ["invoice_date", "date"], ["line_date", "date"], ["remark", "text"]],
    wid(plan.lines.map((l) => ({
      job_card_id: jobIds.get(l.jobRef),
      line_type: l.lineType,
      labour_item_id: l.labourRef ? labourIds.get(l.labourRef) ?? null : null,
      part_id: l.partRef ? partIds.get(l.partRef) ?? null : null,
      description: l.description,
      item_code: l.itemCode,
      hsn_code: l.hsnCode,
      qty: l.qty,
      unit: l.unit,
      rate: l.rate,
      discount_amount: l.discountAmount,
      taxable_value: l.taxableValue,
      tax_rate: l.taxRate != null && l.taxRate <= 100 ? l.taxRate : null,
      tax_amount: l.taxAmount,
      total: l.total,
      invoice_no: l.invoiceNo,
      invoice_date: l.invoiceDate,
      line_date: l.lineDate,
      remark: l.remark,
    }))),
    { returning: "id" })).length;

  // ------------------------------------------------------------ issues and run stats
  // Issues from earlier runs that are still open are superseded by this run's list.
  await db.query(`delete from public.import_issues where workshop_id = $1 and resolved_at is null`, [workshopId]);
  await bulk(db, "import_issues",
    [["workshop_id", "uuid"], ["import_run_id", "uuid"], ["entity", "text"], ["legacy_ref", "text"], ["issue_code", "text"],
     ["severity", "text"], ["detail", "jsonb"]],
    plan.issues.map((i) => ({
      workshop_id: workshopId, import_run_id: runId, entity: i.entity, legacy_ref: i.legacyRef,
      issue_code: i.code, severity: i.severity, detail: i.detail,
    })));
  counts.issues = plan.issues.length;

  const stats = { ...plan.stats, ...counts };
  await db.query(`update public.import_runs set finished_at = now(), stats = $2 where id = $1`, [runId, JSON.stringify(stats)]);
  return { workshopId, runId, stats };
}
