// Turns the cleaned OKMechanic CSV rows into Carage records. Pure: no I/O,
// so it can be unit-tested. load.ts writes the result to the database.

import { normalizeIndianMobile } from "../../src/lib/contact/phone";
import { isStandardRegistration, normalizeRegistration } from "../../src/lib/vehicle/registration";
import {
  clean,
  customerType,
  fuelType,
  integer,
  isoDate,
  jobStatus,
  modelName,
  money,
  percent,
  quantity,
  type Row,
} from "./parse";

export interface SourceData {
  customers: Row[];
  vehicles: Row[];
  workOrders: Row[];
  serviceLines: Row[];
  partLines: Row[];
  partsMaster: Row[];
  servicesMaster: Row[];
}

export interface Issue {
  entity: string;
  legacyRef: string | null;
  code: string;
  severity: "info" | "warning" | "error";
  detail: Record<string, unknown>;
}

export interface CustomerRec {
  legacyRef: string;
  type: "individual" | "company";
  name: string;
  companyName: string | null;
  phone: string | null;
  phoneRaw: string | null;
  email: string | null;
  address: string | null;
  gstin: string | null;
}

export interface VehicleRec {
  legacyRef: string; // normalised registration
  registrationNo: string;
  registrationRaw: string | null;
  customerRef: string | null;
  make: string | null; // canonical make name, if recognised
  makeText: string | null;
  model: string | null;
  modelText: string | null;
  fuelType: string | null;
  odometerKm: number | null;
  odometerOn: string | null;
  nextServiceDueOn: string | null;
  needsReview: boolean;
  reviewNotes: string | null;
}

export interface PartRec {
  legacyRef: string;
  name: string;
  itemCode: string | null;
  category: string | null;
  hsnCode: string | null;
  taxRate: number | null;
  purchasePrice: number | null;
  salePrice: number | null;
  unit: string;
  brand: string | null;
  description: string | null;
  location: string | null;
  stockQty: number;
  lowStockQty: number;
}

export interface LabourRec {
  legacyRef: string;
  name: string;
  operationCode: string | null;
  hsnCode: string | null;
  taxRate: number | null;
  rate: number | null;
}

export interface JobCardRec {
  legacyRef: string;
  jobNo: string | null;
  customerRef: string;
  vehicleRef: string;
  status: string;
  openedOn: string;
  odometerKm: number | null;
  totalAmount: number;
  receivedAmount: number;
  payload: Record<string, unknown>;
}

export interface InvoiceRec {
  jobRef: string;
  invoiceNo: string;
  invoiceDate: string;
  totalAmount: number;
}

export interface PaymentRec {
  jobRef: string;
  invoiceKey: string | null; // invoiceNo|invoiceDate
  amount: number;
  paidOn: string;
}

export interface LineRec {
  jobRef: string;
  lineType: "labour" | "part";
  labourRef: string | null;
  partRef: string | null;
  description: string;
  itemCode: string | null;
  hsnCode: string | null;
  qty: number;
  unit: string | null;
  rate: number;
  discountAmount: number;
  taxableValue: number | null;
  taxRate: number | null;
  taxAmount: number;
  total: number;
  invoiceNo: string | null;
  invoiceDate: string | null;
  lineDate: string | null;
  remark: string | null;
}

export interface ImportPlan {
  customers: CustomerRec[];
  vehicles: VehicleRec[];
  parts: PartRec[];
  labour: LabourRec[];
  jobCards: JobCardRec[];
  invoices: InvoiceRec[];
  payments: PaymentRec[];
  lines: LineRec[];
  issues: Issue[];
  stats: Record<string, number>;
}

export type MakeResolver = (text: string) => string | null;

const isRoRef = (ref: string) => /^RO\d+$/i.test(ref);

export function customerKey(name: string | null, rawPhone: string | null): string {
  const phone = normalizeIndianMobile(rawPhone);
  if (phone) return phone;
  const digits = (rawPhone ?? "").replace(/\D/g, "");
  return `nophone:${(name ?? "UNKNOWN").toUpperCase()}|${digits}`;
}

export function workOrderKey(row: Row): string {
  return `${clean(row.ref)}|${row.date}|${clean(row.vehicle_key) ?? ""}`;
}

export function transform(src: SourceData, resolveMake: MakeResolver): ImportPlan {
  const issues: Issue[] = [];
  const stats: Record<string, number> = {};
  const bump = (k: string, n = 1) => (stats[k] = (stats[k] ?? 0) + n);
  const issue = (entity: string, legacyRef: string | null, code: string, detail: Record<string, unknown> = {}, severity: Issue["severity"] = "warning") =>
    issues.push({ entity, legacyRef, code, severity, detail });

  // ---------------------------------------------------------------- customers
  const customers = new Map<string, CustomerRec>();
  const upsertCustomer = (r: {
    name: string | null; phone: string | null; type?: "individual" | "company" | null;
    companyName?: string | null; email?: string | null; address?: string | null; gstin?: string | null;
  }, origin: string): string => {
    const key = customerKey(r.name, r.phone);
    const existing = customers.get(key);
    if (!existing) {
      const phone = normalizeIndianMobile(r.phone);
      customers.set(key, {
        legacyRef: key,
        type: r.type ?? "individual",
        name: r.name ?? "Unknown",
        companyName: r.companyName ?? null,
        phone,
        phoneRaw: clean(r.phone),
        email: r.email ?? null,
        address: r.address ?? null,
        gstin: r.gstin ?? null,
      });
      if (!phone) issue("customer", key, "invalid_phone", { name: r.name, phone: r.phone, origin });
      return key;
    }
    if (r.name && existing.name.toUpperCase() !== r.name.toUpperCase() && origin === "customers.csv") {
      issue("customer", key, "merged_by_phone", { kept: existing.name, merged: r.name }, "info");
    }
    existing.companyName ??= r.companyName ?? null;
    existing.email ??= r.email ?? null;
    existing.address ??= r.address ?? null;
    existing.gstin ??= r.gstin ?? null;
    return key;
  };

  for (const r of src.customers) {
    upsertCustomer({
      name: clean(r.customer_name),
      phone: clean(r.phone_number),
      type: customerType(r.customer_type),
      companyName: clean(r.company_name),
      email: clean(r.email)?.toLowerCase() ?? null,
      address: clean(r.address),
      gstin: clean(r.tax_vat_no)?.toUpperCase() ?? null,
    }, "customers.csv");
  }

  // ---------------------------------------------------------------- work orders (first pass: who owns what)
  const workOrders = src.workOrders.filter((r) => {
    if (!clean(r.ref) || !isoDate(r.date)) {
      bump("work_orders_skipped_summary_rows");
      return false;
    }
    return true;
  });
  // newest first, to find each vehicle's latest owner and odometer
  const latestWoByVehicle = new Map<string, Row>();
  for (const r of [...workOrders].sort((a, b) => b.date.localeCompare(a.date))) {
    const vk = normalizeRegistration(clean(r.vehicle_key) ?? clean(r.vehicle) ?? "");
    if (vk && !latestWoByVehicle.has(vk)) latestWoByVehicle.set(vk, r);
  }

  // ---------------------------------------------------------------- vehicles
  const vehicleRows = new Map<string, Row[]>();
  for (const r of src.vehicles) {
    const key = normalizeRegistration(clean(r.vehicle_key) ?? clean(r.vehicle_number) ?? "");
    if (!key) { bump("vehicles_skipped_no_registration"); continue; }
    vehicleRows.set(key, [...(vehicleRows.get(key) ?? []), r]);
  }

  const vehicles = new Map<string, VehicleRec>();
  const buildVehicle = (key: string, rows: Row[], wo: Row | undefined) => {
    // Owner: the customer on the latest work order wins; else the first vehicle row.
    let ownerRow: Row | undefined = rows[0];
    if (wo && rows.length > 1) {
      const woPhone = normalizeIndianMobile(wo.customer_phone_number);
      ownerRow = rows.find((r) => normalizeIndianMobile(r.phone_number) === woPhone) ?? rows[0];
    }
    let customerRef: string | null = null;
    if (ownerRow) {
      customerRef = upsertCustomer({
        name: clean(ownerRow.customer_name),
        phone: clean(ownerRow.phone_number),
        type: customerType(ownerRow.customer_type),
        address: clean(ownerRow.address),
      }, "vehicles.csv");
    } else if (wo) {
      customerRef = upsertCustomer({ name: clean(wo.customer_name), phone: clean(wo.customer_phone_number) }, "work_orders.csv");
    }
    if (rows.length > 1) {
      const owners = new Set(rows.map((r) => customerKey(clean(r.customer_name), clean(r.phone_number))));
      issue("vehicle", key, "duplicate_registration", {
        rows: rows.length,
        owners: rows.map((r) => ({ name: clean(r.customer_name), phone: clean(r.phone_number) })),
        distinct_owners: owners.size,
      }, owners.size > 1 ? "warning" : "info");
    }

    const makeText = clean(rows[0]?.make) ?? clean(wo?.brand);
    const make = makeText ? resolveMake(makeText) : null;
    if (makeText && !make) issue("vehicle", key, "unknown_make", { make: makeText });

    const modelText = clean(rows[0]?.model) ?? clean(wo?.model);
    const csvOdo = integer(rows[0]?.odometer);
    const woOdo = integer(wo?.odometer);
    const useWo = woOdo != null && (csvOdo == null || woOdo >= csvOdo);
    const standard = isStandardRegistration(key);
    if (!standard) issue("vehicle", key, "non_standard_registration", { registration: clean(rows[0]?.vehicle_number) ?? clean(wo?.vehicle) });

    const notes: string[] = [];
    if (!standard) notes.push("Registration doesn't match the Indian format");
    if (rows.length > 1) notes.push(`Listed ${rows.length} times in OKMechanic`);
    if (makeText && !make) notes.push(`Unrecognised make "${makeText}"`);

    vehicles.set(key, {
      legacyRef: key,
      registrationNo: key,
      registrationRaw: clean(rows[0]?.vehicle_number) ?? clean(wo?.vehicle),
      customerRef,
      make,
      makeText,
      model: make ? modelName(modelText) : null,
      modelText,
      fuelType: fuelType(wo?.fuel_type),
      odometerKm: useWo ? woOdo : csvOdo,
      odometerOn: useWo ? (isoDate(wo?.date) ?? null) : null,
      nextServiceDueOn: isoDate(rows[0]?.next_service_due_date),
      needsReview: notes.length > 0,
      reviewNotes: notes.length ? notes.join("; ") : null,
    });
  };

  for (const [key, rows] of vehicleRows) buildVehicle(key, rows, latestWoByVehicle.get(key));
  for (const [key, wo] of latestWoByVehicle) {
    if (!vehicles.has(key)) {
      buildVehicle(key, [], wo);
      bump("vehicles_created_from_work_orders");
    }
  }

  // ---------------------------------------------------------------- parts and labour masters
  const parts: PartRec[] = [];
  const partByCode = new Map<string, string | null>(); // null = ambiguous code
  const partByName = new Map<string, string>();
  for (const r of src.partsMaster) {
    const id = clean(r["item_id_(do_not_changed)"]);
    const name = clean(r.item_name);
    if (!id || !name) { bump("parts_skipped"); continue; }
    const code = clean(r.item_code);
    parts.push({
      legacyRef: id,
      name,
      itemCode: code,
      category: clean(r.category),
      hsnCode: clean(r.hsn_code),
      taxRate: percent(r.item_tax),
      purchasePrice: money(r.purchase_price),
      salePrice: money(r.sale_price),
      unit: clean(r.unit_type)?.toUpperCase() ?? "UNT",
      brand: clean(r.item_brand),
      description: clean(r.item_description),
      location: clean(r.location),
      stockQty: money(r.total_stock) ?? 0,
      lowStockQty: money(r.low_stock_qty) ?? 0,
    });
    if (code) partByCode.set(code, partByCode.has(code) ? null : id);
    if (!partByName.has(name.toUpperCase())) partByName.set(name.toUpperCase(), id);
  }

  const labourMap = new Map<string, LabourRec>();
  for (const r of src.servicesMaster) {
    const name = clean(r.labour_name);
    if (!name) continue;
    const key = name.toUpperCase();
    if (labourMap.has(key)) { bump("labour_merged_duplicates"); continue; }
    labourMap.set(key, {
      legacyRef: key,
      name,
      operationCode: clean(r.service_code),
      hsnCode: clean(r.labour_hsn_code),
      taxRate: percent(r.labour_tax),
      rate: money(r.labour_rate),
    });
  }

  // ---------------------------------------------------------------- job cards
  // Service lines carry the RO no. and the invoice no.; they bridge invoices to work orders.
  const roByInvoice = new Map<string, string>(); // `${inv}|${orderDate}` -> RO
  const invoiceDateByWo = new Map<string, string>(); // `${inv}|${orderDate}` -> invoice date
  const woByInvoiceDate = new Map<string, string>(); // `${inv}|${invDate}` -> `${inv}|${orderDate}`
  for (const s of src.serviceLines) {
    const inv = clean(s.inv_rec_no);
    const ro = clean(s.ref_no);
    const orderDate = isoDate(s.order_date);
    const invDate = isoDate(s.inv_rec_date);
    if (inv && orderDate) {
      if (ro) roByInvoice.set(`${inv}|${orderDate}`, ro);
      if (invDate) {
        invoiceDateByWo.set(`${inv}|${orderDate}`, invDate);
        woByInvoiceDate.set(`${inv}|${invDate}`, `${inv}|${orderDate}`);
      }
    }
  }

  const jobCards: JobCardRec[] = [];
  const jobByRefDate = new Map<string, string>(); // `${ref}|${date}` -> job legacyRef (first wins)
  const jobsByRef = new Map<string, { date: string; key: string }[]>();
  const usedJobNos = new Set<string>();
  const invoices: InvoiceRec[] = [];
  const invoiceKeys = new Set<string>();
  const payments: PaymentRec[] = [];

  for (const r of workOrders) {
    const ref = clean(r.ref)!;
    const date = r.date;
    const key = workOrderKey(r);
    const vehicleKey = normalizeRegistration(clean(r.vehicle_key) ?? clean(r.vehicle) ?? "");
    if (!vehicleKey) { issue("job_card", key, "no_vehicle", { ref, date }, "error"); continue; }

    const customerRef = upsertCustomer({ name: clean(r.customer_name), phone: clean(r.customer_phone_number) }, "work_orders.csv");

    let jobNo: string | null = isRoRef(ref) ? ref.toUpperCase() : (roByInvoice.get(`${ref}|${date}`) ?? null);
    if (jobNo && usedJobNos.has(jobNo)) {
      issue("job_card", key, "duplicate_job_no", { job_no: jobNo });
      jobNo = null;
    }
    if (jobNo) usedJobNos.add(jobNo);

    const status = jobStatus(r.status);
    if (!status) issue("job_card", key, "unknown_status", { status: r.status });

    const total = money(r.total) ?? 0;
    const received = money(r.received) ?? 0;
    const due = money(r.due);
    if (due != null && Math.abs(total - received - due) > 1) {
      issue("job_card", key, "due_mismatch", { total, received, due });
    }

    jobCards.push({
      legacyRef: key,
      jobNo,
      customerRef,
      vehicleRef: vehicleKey,
      status: status ?? "closed",
      openedOn: date,
      odometerKm: integer(r.odometer),
      totalAmount: total,
      receivedAmount: received,
      payload: {
        ref,
        services: clean(r.services),
        spare_parts: clean(r.spare_parts),
        brand: clean(r.brand),
        model: clean(r.model),
        fuel_type: clean(r.fuel_type),
        status: clean(r.status),
        customer_name: clean(r.customer_name),
        customer_phone: clean(r.customer_phone_number),
      },
    });
    if (!jobByRefDate.has(`${ref}|${date}`)) jobByRefDate.set(`${ref}|${date}`, key);
    jobsByRef.set(ref, [...(jobsByRef.get(ref) ?? []), { date, key }]);

    if (!isRoRef(ref)) {
      const invoiceDate = invoiceDateByWo.get(`${ref}|${date}`) ?? date;
      const invoiceKey = `${ref}|${invoiceDate}`;
      if (invoiceKeys.has(invoiceKey)) {
        issue("invoice", key, "duplicate_invoice_no", { invoice_no: ref, invoice_date: invoiceDate });
      } else {
        invoiceKeys.add(invoiceKey);
        invoices.push({ jobRef: key, invoiceNo: ref, invoiceDate, totalAmount: total });
      }
      if (received !== 0) {
        payments.push({ jobRef: key, invoiceKey: invoiceKeys.has(invoiceKey) ? invoiceKey : null, amount: received, paidOn: invoiceDate });
      }
    } else if (received !== 0) {
      payments.push({ jobRef: key, invoiceKey: null, amount: received, paidOn: date });
    }
  }
  for (const list of jobsByRef.values()) list.sort((a, b) => a.date.localeCompare(b.date));

  // ---------------------------------------------------------------- lines
  const lines: LineRec[] = [];

  for (const s of src.serviceLines) {
    const description = clean(s.service);
    const orderDate = isoDate(s.order_date);
    if (!description || !orderDate) { bump("service_lines_skipped_blank"); continue; }
    const inv = clean(s.inv_rec_no);
    const ro = clean(s.ref_no);
    const jobRef = (inv && jobByRefDate.get(`${inv}|${orderDate}`)) || (ro && jobByRefDate.get(`${ro}|${orderDate}`)) || (ro && jobsByRef.get(ro)?.at(-1)?.key) || null;
    if (!jobRef) {
      issue("job_card_line", `${ro ?? ""}|${inv ?? ""}`, "unmatched_service_line", { ro, invoice_no: inv, order_date: orderDate, service: description });
      continue;
    }
    const { qty } = quantity(s.qty);
    const rate = money(s.rate) ?? 0;
    const discount = money(s.discount) ?? 0;
    const tax = money(s.tax) ?? 0;
    const taxable = Math.round((qty * rate - discount) * 100) / 100;
    lines.push({
      jobRef,
      lineType: "labour",
      labourRef: labourMap.has(description.toUpperCase()) ? description.toUpperCase() : null,
      partRef: null,
      description,
      itemCode: null,
      hsnCode: null,
      qty,
      unit: null,
      rate,
      discountAmount: discount,
      taxableValue: taxable,
      taxRate: taxable > 0 ? Math.round((tax / taxable) * 10000) / 100 : null,
      taxAmount: tax,
      total: money(s.total) ?? taxable + tax,
      invoiceNo: inv,
      invoiceDate: isoDate(s.inv_rec_date),
      lineDate: isoDate(s.service_date),
      remark: null,
    });
  }

  for (const p of src.partLines) {
    const description = clean(p.item_name);
    const ref = clean(p.reference);
    const date = isoDate(p.date);
    if (!description || !ref || !date) { bump("part_lines_skipped_blank"); continue; }
    // 1) invoice no. + invoice date via service lines; 2) same ref on that date;
    // 3) the latest work order with that ref on or before the invoice date.
    const bridged = woByInvoiceDate.get(`${ref}|${date}`);
    const jobRef =
      (bridged && jobByRefDate.get(bridged)) ||
      jobByRefDate.get(`${ref}|${date}`) ||
      jobsByRef.get(ref)?.filter((j) => j.date <= date).at(-1)?.key ||
      null;
    if (!jobRef) {
      issue("job_card_line", ref, "unmatched_part_line", { reference: ref, date, item: description });
      continue;
    }
    const code = clean(p.item_code);
    const partRef = (code && partByCode.get(code)) || partByName.get(description.toUpperCase()) || null;
    const { qty, unit } = quantity(p.qty);
    lines.push({
      jobRef,
      lineType: "part",
      labourRef: null,
      partRef,
      description,
      itemCode: code,
      hsnCode: clean(p.hsn_code),
      qty,
      unit,
      rate: money(p.rate) ?? 0,
      discountAmount: money(p.discount_amount) ?? 0,
      taxableValue: money(p.taxable_value),
      taxRate: percent(p.tax),
      taxAmount: money(p.tax_amount) ?? 0,
      total: money(p.total) ?? 0,
      invoiceNo: ref,
      invoiceDate: date,
      lineDate: date,
      remark: clean(p.remark),
    });
  }

  // Lines that don't map to a master item are still imported as free text.
  bump("labour_lines_without_master", lines.filter((l) => l.lineType === "labour" && !l.labourRef).length);
  bump("part_lines_without_master", lines.filter((l) => l.lineType === "part" && !l.partRef).length);

  return {
    customers: [...customers.values()],
    vehicles: [...vehicles.values()],
    parts,
    labour: [...labourMap.values()],
    jobCards,
    invoices,
    payments,
    lines,
    issues,
    stats,
  };
}
