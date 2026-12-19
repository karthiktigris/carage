import { describe, expect, it } from "vitest";
import { money, percent, quantity, jobStatus, modelName } from "./parse";
import { transform, type SourceData } from "./transform";

// Synthetic rows shaped like the cleaned OKMechanic export. No real customer data.
const wo = (o: Record<string, string>) => ({
  date: "", ref: "", customer_name: "", customer_phone_number: "", brand: "", model: "", type: "Car", vehicle: "",
  fuel_type: "", total: "0", received: "0", due: "0", status: "DELIVERED", services: "", spare_parts: "", odometer: "", vehicle_key: "",
  ...o,
});

const src: SourceData = {
  customers: [
    { date: "2024-01-01", customer_type: "Individual", customer_name: "Asha", company_name: "", phone_number: "9800000001", email: "", address: "", tax_vat_no: "", salesperson: "" },
    { date: "2024-01-02", customer_type: "Company", customer_name: "Ravi Traders", company_name: "Ravi Traders", phone_number: "+91 98000 00002", email: "A@X.IN", address: "", tax_vat_no: "", salesperson: "" },
    { date: "2024-01-03", customer_type: "Individual", customer_name: "No Phone", company_name: "", phone_number: "99999", email: "", address: "", tax_vat_no: "", salesperson: "" },
  ],
  vehicles: [
    { customer_type: "INDIVIDUAL", customer_name: "Asha", phone_number: "9800000001", address: "", vehicle_number: "TN38AX0001", make: "MARUTI SUZUKI", model: "swift  dzire", odometer: "1000", next_service_due_date: "2025-01-01", vehicle_key: "TN38AX0001" },
    { customer_type: "INDIVIDUAL", customer_name: "Old Owner", phone_number: "9800000009", address: "", vehicle_number: "TN38AX0001", make: "MARUTI SUZUKI", model: "swift dzire", odometer: "", next_service_due_date: "", vehicle_key: "TN38AX0001" },
    { customer_type: "COMPANY", customer_name: "Ravi Traders", phone_number: "9800000002", address: "", vehicle_number: "santro", make: "Hyundai", model: "Santro", odometer: "", next_service_due_date: "", vehicle_key: "SANTRO" },
  ],
  workOrders: [
    wo({ date: "2024-02-01", ref: "REC1", customer_name: "Asha", customer_phone_number: "9800000001", vehicle: "TN38AX0001", vehicle_key: "TN38AX0001", fuel_type: "Petrol", total: "1180.00", received: "1180.00", due: "0", odometer: "5000" }),
    // invoice no. reused the next financial year on another car
    wo({ date: "2025-04-10", ref: "REC1", customer_name: "Ravi", customer_phone_number: "9800000002", vehicle: "santro", vehicle_key: "SANTRO", total: "500.00", received: "0", due: "500" }),
    // open job, not invoiced yet
    wo({ date: "2025-05-01", ref: "RO9", customer_name: "Walk-in", customer_phone_number: "9800000003", brand: "Cheverolet", model: "Beat", vehicle: "KA01AB1234", vehicle_key: "KA01AB1234", status: "IN PROGRESS", total: "0", received: "0", due: "0" }),
    // summary row at the bottom of the export
    wo({ total: "1680.00", received: "1180.00", due: "500.00" }),
  ],
  serviceLines: [
    { order_date: "2024-02-01", ref: "WORK ORDER", ref_no: "RO1", inv_rec_date: "2024-02-03", inv_rec_no: "REC1", service_date: "2024-02-01", service: "PMS", qty: "1", rate: "1000.00", discount: "0.00", tax: "180.00", total: "1180.00" },
    { order_date: "2025-05-01", ref: "WORK ORDER", ref_no: "RO9", inv_rec_date: "", inv_rec_no: "", service_date: "2025-05-01", service: "General checkup", qty: "1", rate: "0", discount: "0", tax: "0", total: "0" },
  ],
  partLines: [
    { date: "2024-02-03", reference: "REC1", item_name: "Oil filter", item_code: "OF1", hsn_code: "8421", qty: "1 UNT", rate: "300.00", discount: "0%", discount_amount: "0", taxable_value: "254.24", tax: "18%", tax_amount: "45.76", total: "300", remark: "" },
    { date: "2025-04-12", reference: "REC1", item_name: "Wiper", item_code: "", hsn_code: "", qty: "2 PCS", rate: "250", discount: "0%", discount_amount: "0", taxable_value: "", tax: "018%", tax_amount: "", total: "500", remark: "" },
    { date: "2025-01-01", reference: "INVOICE999", item_name: "Orphan", item_code: "", hsn_code: "", qty: "1 UNT", rate: "1", discount: "0%", discount_amount: "0", taxable_value: "", tax: "18%", tax_amount: "", total: "1", remark: "" },
  ],
  partsMaster: [
    { "item_id_(do_not_changed)": "1", category: "Spare Part", item_name: "Oil filter", item_code: "OF1", location: "", hsn_code: "8421", item_tax: "18", purchase_price: "200", sale_price: "300", low_stock_qty: "0", unit_type: "UNT", item_brand: "", item_description: "", total_stock: "-1" },
  ],
  servicesMaster: [
    { labour_name: "PMS", labour_rate: "1000", labour_tax: "18", labour_hsn_code: "", service_code: "SERVICE", service_barcode: "" },
    { labour_name: "pms", labour_rate: "1000", labour_tax: "18", labour_hsn_code: "", service_code: "", service_barcode: "" },
  ],
};

const makes: Record<string, string> = { "MARUTI SUZUKI": "Maruti Suzuki", HYUNDAI: "Hyundai", CHEVEROLET: "Chevrolet" };
const plan = transform(src, (t) => makes[t.toUpperCase()] ?? null);
const codes = plan.issues.map((i) => i.code);

describe("parsers", () => {
  it("parses money, percent, quantity, status and model names", () => {
    expect(money("1,24,652.00")).toBe(124652);
    expect(percent("018%")).toBe(18);
    expect(percent("%")).toBeNull();
    expect(quantity("3 LTR")).toEqual({ qty: 3, unit: "LTR" });
    expect(jobStatus("IN PROGRESS")).toBe("in_progress");
    expect(jobStatus("CREATED")).toBe("draft");
    expect(modelName("swift-dzire ")).toBe("SWIFT DZIRE");
  });
});

describe("transform", () => {
  it("skips the export's summary rows", () => {
    expect(plan.jobCards).toHaveLength(3);
    expect(plan.stats.work_orders_skipped_summary_rows).toBe(1);
  });

  it("merges customers by phone and keeps the company type", () => {
    const ravi = plan.customers.find((c) => c.phone === "9800000002");
    expect(ravi?.type).toBe("company");
    expect(ravi?.email).toBe("a@x.in");
    expect(codes).toContain("invalid_phone");
  });

  it("creates one VIN-pending vehicle per plate, owned by the latest customer", () => {
    const v = plan.vehicles.find((x) => x.registrationNo === "TN38AX0001")!;
    expect(plan.vehicles.filter((x) => x.registrationNo === "TN38AX0001")).toHaveLength(1);
    expect(v.customerRef).toBe("9800000001");
    expect(v.make).toBe("Maruti Suzuki");
    expect(v.model).toBe("SWIFT DZIRE");
    expect(v.odometerKm).toBe(5000);
    expect(codes).toContain("duplicate_registration");
  });

  it("flags non-standard plates and maps misspelt makes", () => {
    expect(plan.vehicles.find((x) => x.registrationNo === "SANTRO")?.needsReview).toBe(true);
    expect(codes).toContain("non_standard_registration");
    expect(plan.vehicles.find((x) => x.registrationNo === "KA01AB1234")?.make).toBe("Chevrolet");
  });

  it("keeps reused invoice numbers apart by date and takes the RO no. from service lines", () => {
    const [first, second, open] = plan.jobCards;
    expect(first.jobNo).toBe("RO1");
    expect(second.jobNo).toBeNull();
    expect(open.jobNo).toBe("RO9");
    expect(open.status).toBe("in_progress");
    expect(plan.invoices.map((i) => `${i.invoiceNo}|${i.invoiceDate}`)).toEqual(["REC1|2024-02-03", "REC1|2025-04-10"]);
    expect(plan.payments).toHaveLength(1);
  });

  it("links labour and part lines to the right work order", () => {
    const [first, second, open] = plan.jobCards;
    const linesFor = (ref: string) => plan.lines.filter((l) => l.jobRef === ref);
    expect(linesFor(first.legacyRef).map((l) => l.description).sort()).toEqual(["Oil filter", "PMS"]);
    expect(linesFor(second.legacyRef).map((l) => l.description)).toEqual(["Wiper"]);
    expect(linesFor(open.legacyRef).map((l) => l.description)).toEqual(["General checkup"]);
    const pms = plan.lines.find((l) => l.description === "PMS")!;
    expect(pms.labourRef).toBe("PMS");
    expect(pms.taxRate).toBe(18);
    expect(plan.lines.find((l) => l.description === "Oil filter")?.partRef).toBe("1");
    expect(plan.lines.find((l) => l.description === "Wiper")).toMatchObject({ qty: 2, unit: "PCS", taxRate: 18 });
    expect(codes).toContain("unmatched_part_line");
  });

  it("merges duplicate labour names", () => {
    expect(plan.labour).toHaveLength(1);
  });
});
