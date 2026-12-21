// Reading a car's papers from a photo or PDF: what we ask for, and how the
// answer turns into changes the owner confirms before anything is saved.
// Pure functions only, so they can be tested without calling the model.

import * as z from "zod/v4";
import { normalizeRegistration } from "../vehicle/registration";
import { checkVin } from "../vehicle/vin";

export const SCAN_KINDS = ["insurance", "rc", "puc", "vin", "battery"] as const;
export type ScanKind = (typeof SCAN_KINDS)[number];

export const SCAN_KIND_LABEL: Record<ScanKind, { title: string; hint: string }> = {
  insurance: { title: "Insurance policy", hint: "The policy schedule page, or the PDF from your insurer" },
  rc: { title: "RC (registration)", hint: "Front and back of the smart card, or the RC PDF" },
  puc: { title: "PUC certificate", hint: "The pollution certificate slip" },
  vin: { title: "VIN plate", hint: "The chassis number plate, usually by the driver's door or under the windscreen" },
  battery: { title: "Battery label", hint: "The top or side of the battery, with the brand and date code" },
};

const isoDate = z.string().describe("A date as YYYY-MM-DD");

export const ScanResult = z.object({
  document: z
    .enum(["insurance_policy", "registration_certificate", "puc_certificate", "vin_plate", "battery_label", "other"])
    .describe("What the image or PDF actually shows"),
  registration_no: z.string().nullable().describe("Number plate as printed, e.g. TN37BC9453"),
  vin: z.string().nullable().describe("17-character VIN / chassis number"),
  make: z.string().nullable(),
  model: z.string().nullable(),
  fuel_type: z.enum(["petrol", "diesel", "cng", "lpg", "electric", "hybrid"]).nullable(),
  manufacture_year: z.number().int().nullable().describe("Year of manufacture (RC: month/year of mfg)"),
  registration_date: isoDate.nullable(),
  insurer: z.string().nullable(),
  policy_number: z.string().nullable(),
  insurance_expiry: isoDate.nullable().describe("When cover ends; with separate own-damage and third-party periods, the own-damage end"),
  puc_expiry: isoDate.nullable(),
  battery_brand: z.string().nullable(),
  battery_manufactured: isoDate.nullable().describe("Battery manufacture date, first of the month if only month and year"),
  battery_warranty_until: isoDate.nullable(),
  unclear: z.string().nullable().describe("Anything that could not be read reliably, in one short sentence"),
});
export type ScanResult = z.infer<typeof ScanResult>;

export const SCAN_SYSTEM_PROMPT = `You read Indian vehicle documents and photos for a car owner's app: insurance policies, RC (registration certificates), PUC certificates, VIN or chassis plates, and car battery labels.

Copy values exactly as printed. Indian documents write dates day first (DD/MM/YYYY or DD-Mon-YYYY); return every date as YYYY-MM-DD. When a field isn't shown, or you can't read it with confidence, return null rather than a guess, and say what was unclear in "unclear".

Insurance: insurance_expiry is the date cover ends. When the policy lists separate own-damage and third-party periods, use the own-damage end date, because that is the renewal the owner must not miss.
RC: manufacture_year comes from "Month/Yr of Mfg"; registration_date from "Date of Reg". The chassis number on an RC is the VIN.
Battery: decode the manufacture date if the brand prints it plainly or as a common month/year code; if you can't decode it, return null.
Set "document" to what the image really shows, even if it isn't what the owner said it was.`;

export type ScanCar = {
  registration_no: string;
  vin: string | null;
  fuel_type: string | null;
  manufacture_year: number | null;
  insurance_expiry_on: string | null;
  puc_expiry_on: string | null;
  battery_fitted_on: string | null;
};

export type ScanField = "insurance_expiry_on" | "puc_expiry_on" | "vin" | "manufacture_year" | "fuel_type" | "battery_fitted_on";

export type Proposal = {
  field: ScanField;
  label: string;
  value: string;
  current: string | null;
  /** On by default when the car has nothing there yet or the document is newer. */
  checked: boolean;
  note?: string;
};

export type ScanReview = { proposals: Proposal[]; warnings: string[]; facts: { label: string; value: string }[] };

const DOC_FOR_KIND: Record<ScanKind, ScanResult["document"]> = {
  insurance: "insurance_policy",
  rc: "registration_certificate",
  puc: "puc_certificate",
  vin: "vin_plate",
  battery: "battery_label",
};

const DOC_NAME: Record<ScanResult["document"], string> = {
  insurance_policy: "an insurance policy",
  registration_certificate: "an RC",
  puc_certificate: "a PUC certificate",
  vin_plate: "a VIN plate",
  battery_label: "a battery label",
  other: "something else",
};

/** A real calendar date between 1950 and 15 years from `today`, or null. */
export function cleanDate(value: string | null | undefined, today: string): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) return null;
  const year = d.getUTCFullYear();
  if (year < 1950 || year > Number(today.slice(0, 4)) + 15) return null;
  return value;
}

/** Turns what was read into changes for this car, for the owner to confirm. */
export function reviewScan(kind: ScanKind, result: ScanResult, car: ScanCar, today: string): ScanReview {
  const proposals: Proposal[] = [];
  const warnings: string[] = [];
  const facts: { label: string; value: string }[] = [];

  if (result.document !== DOC_FOR_KIND[kind] && result.document !== "other") {
    warnings.push(`This looks like ${DOC_NAME[result.document]}, not ${DOC_NAME[DOC_FOR_KIND[kind]]}. Check the values before saving.`);
  } else if (result.document === "other") {
    warnings.push(`This doesn't look like ${DOC_NAME[DOC_FOR_KIND[kind]]}. Try a clearer photo of the whole page.`);
  }

  const plate = result.registration_no ? normalizeRegistration(result.registration_no) : "";
  if (plate && plate !== car.registration_no) {
    warnings.push(`This document is for ${plate}, not ${car.registration_no}. Only save it if that's a typo on the paper.`);
  }

  const date = (field: ScanField, label: string, raw: string | null, current: string | null, note?: string) => {
    const value = cleanDate(raw, today);
    if (!value || value === current) return;
    proposals.push({ field, label, value, current, checked: !current || value > current, note });
  };

  date("insurance_expiry_on", "Insurance valid until", result.insurance_expiry, car.insurance_expiry_on);
  date("puc_expiry_on", "PUC valid until", result.puc_expiry, car.puc_expiry_on);
  const battery = cleanDate(result.battery_manufactured, today);
  if (battery && battery <= today) {
    date(
      "battery_fitted_on",
      "Battery fitted on",
      battery,
      car.battery_fitted_on,
      "We used the date the battery was made. Change it if it was fitted later.",
    );
  }

  if (result.vin) {
    const c = checkVin(result.vin);
    if (c.ok && c.vin !== car.vin) {
      proposals.push({ field: "vin", label: "VIN", value: c.vin, current: car.vin, checked: !car.vin });
    } else if (!c.ok) {
      warnings.push(`The VIN read as ${result.vin}, which isn't a valid 17-character VIN. Type it in under Update details if you can read it.`);
    }
  }

  const year = result.manufacture_year;
  if (year && Number.isInteger(year) && year >= 1950 && year <= Number(today.slice(0, 4)) + 1 && year !== car.manufacture_year) {
    proposals.push({ field: "manufacture_year", label: "Year made", value: String(year), current: car.manufacture_year ? String(car.manufacture_year) : null, checked: !car.manufacture_year });
  }
  if (result.fuel_type && result.fuel_type !== car.fuel_type) {
    proposals.push({ field: "fuel_type", label: "Fuel", value: result.fuel_type, current: car.fuel_type, checked: !car.fuel_type });
  }

  if (result.insurer) facts.push({ label: "Insurer", value: result.insurer });
  if (result.policy_number) facts.push({ label: "Policy number", value: result.policy_number });
  if (result.battery_brand) facts.push({ label: "Battery", value: result.battery_brand });
  const warranty = cleanDate(result.battery_warranty_until, today);
  if (warranty) facts.push({ label: "Battery warranty until", value: warranty });
  if (result.unclear) warnings.push(result.unclear);

  return { proposals, warnings, facts };
}

/** Checks one confirmed value from the review form before it's written. */
export function parseConfirmed(field: ScanField, raw: string, today: string): string | number | null {
  const v = raw.trim();
  switch (field) {
    case "insurance_expiry_on":
    case "puc_expiry_on":
    case "battery_fitted_on":
      return cleanDate(v, today);
    case "vin": {
      const c = checkVin(v);
      return c.ok ? c.vin : null;
    }
    case "manufacture_year": {
      const n = Number(v);
      return Number.isInteger(n) && n >= 1950 && n <= Number(today.slice(0, 4)) + 1 ? n : null;
    }
    case "fuel_type":
      return ["petrol", "diesel", "cng", "lpg", "electric", "hybrid"].includes(v) ? v : null;
  }
}

export const SCAN_FIELDS: ScanField[] = ["insurance_expiry_on", "puc_expiry_on", "vin", "manufacture_year", "fuel_type", "battery_fitted_on"];

/** Values for the "Add your car" form from a scanned RC or policy. Only what was read cleanly. */
export function prefillNewCar(
  result: ScanResult,
  makes: { id: string; name: string }[],
  today: string,
): { values: Record<string, string>; filled: string[]; warnings: string[] } {
  const values: Record<string, string> = {};
  const filled: string[] = [];
  const warnings: string[] = [];
  const put = (key: string, label: string, value: string | null | undefined) => {
    if (!value) return;
    values[key] = value;
    filled.push(label);
  };

  if (result.document === "other") warnings.push("This doesn't look like an RC or insurance policy. Check everything before saving.");

  put("plate", "number plate", result.registration_no ? normalizeRegistration(result.registration_no) : null);

  const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  if (result.make) {
    const doc = words(result.make);
    const make = makes.find((m) => {
      const name = words(m.name);
      return name.length > 0 && (name.every((w) => doc.includes(w)) || doc[0] === name[0]);
    });
    if (make) put("makeId", "make", make.id);
  }
  put("model", "model", result.model?.trim() || null);

  if (result.vin) {
    const c = checkVin(result.vin);
    if (c.ok) put("vin", "VIN", c.vin);
    else warnings.push(`The VIN read as ${result.vin}, which isn't a valid 17-character VIN. Check it on the RC.`);
  }
  put("fuel", "fuel", result.fuel_type);
  const year = result.manufacture_year;
  if (year && Number.isInteger(year) && year >= 1950 && year <= Number(today.slice(0, 4)) + 1) put("year", "year made", String(year));
  put("insuranceExpiry", "insurance expiry", cleanDate(result.insurance_expiry, today));
  put("pucExpiry", "PUC expiry", cleanDate(result.puc_expiry, today));
  return { values, filled, warnings };
}
