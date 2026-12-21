import { describe, expect, it } from "vitest";
import { cleanDate, parseConfirmed, reviewScan, type ScanCar, type ScanResult, prefillNewCar } from "./scan";

const today = "2026-12-21";
const car: ScanCar = {
  registration_no: "TN37BC9453",
  vin: null,
  fuel_type: "petrol",
  manufacture_year: 2019,
  insurance_expiry_on: "2026-02-03",
  puc_expiry_on: null,
  battery_fitted_on: null,
};
const blank: ScanResult = {
  document: "insurance_policy",
  registration_no: null,
  vin: null,
  make: null,
  model: null,
  fuel_type: null,
  manufacture_year: null,
  registration_date: null,
  insurer: null,
  policy_number: null,
  insurance_expiry: null,
  puc_expiry: null,
  battery_brand: null,
  battery_manufactured: null,
  battery_warranty_until: null,
  unclear: null,
};

describe("cleanDate", () => {
  it("keeps real dates and drops impossible ones", () => {
    expect(cleanDate("2027-02-03", today)).toBe("2027-02-03");
    expect(cleanDate("2027-02-30", today)).toBeNull();
    expect(cleanDate("03/02/2027", today)).toBeNull();
    expect(cleanDate("2099-01-01", today)).toBeNull();
    expect(cleanDate(null, today)).toBeNull();
  });
});

describe("reviewScan", () => {
  it("offers a newer insurance date, ticked, with the old one shown", () => {
    const r = reviewScan("insurance", { ...blank, registration_no: "TN 37 BC 9453", insurance_expiry: "2027-02-03", insurer: "ICICI Lombard" }, car, today);
    expect(r.proposals).toEqual([{ field: "insurance_expiry_on", label: "Insurance valid until", value: "2027-02-03", current: "2026-02-03", checked: true, note: undefined }]);
    expect(r.facts).toEqual([{ label: "Insurer", value: "ICICI Lombard" }]);
    expect(r.warnings).toEqual([]);
  });

  it("warns when the paper is for another car or is a different document", () => {
    const r = reviewScan("insurance", { ...blank, document: "puc_certificate", registration_no: "KA01AB1234", puc_expiry: "2027-06-01" }, car, today);
    expect(r.warnings).toHaveLength(2);
    expect(r.warnings[1]).toContain("KA01AB1234");
    expect(r.proposals[0].field).toBe("puc_expiry_on");
  });

  it("takes a valid VIN and ignores a misread one", () => {
    const ok = reviewScan("vin", { ...blank, document: "vin_plate", vin: "MA3 EWDE1S00 123456" }, car, today);
    expect(ok.proposals[0]).toMatchObject({ field: "vin", value: "MA3EWDE1S00123456", checked: true });
    const bad = reviewScan("vin", { ...blank, document: "vin_plate", vin: "MA3EWDE1S0012345" }, car, today);
    expect(bad.proposals).toEqual([]);
    expect(bad.warnings[0]).toContain("isn't a valid");
  });

  it("does not tick a change that would overwrite what the owner already set", () => {
    const r = reviewScan("rc", { ...blank, document: "registration_certificate", manufacture_year: 2018, fuel_type: "cng" }, car, today);
    expect(r.proposals.map((p) => [p.field, p.checked])).toEqual([
      ["manufacture_year", false],
      ["fuel_type", false],
    ]);
  });

  it("uses the battery's make date as the fitted date, never a future one", () => {
    const r = reviewScan("battery", { ...blank, document: "battery_label", battery_manufactured: "2023-05-01", battery_brand: "Amaron" }, car, today);
    expect(r.proposals[0]).toMatchObject({ field: "battery_fitted_on", value: "2023-05-01", checked: true });
    expect(reviewScan("battery", { ...blank, document: "battery_label", battery_manufactured: "2027-05-01" }, car, today).proposals).toEqual([]);
  });
});

describe("parseConfirmed", () => {
  it("validates what the owner edits before saving", () => {
    expect(parseConfirmed("insurance_expiry_on", "2027-02-03", today)).toBe("2027-02-03");
    expect(parseConfirmed("insurance_expiry_on", "soon", today)).toBeNull();
    expect(parseConfirmed("manufacture_year", "2019", today)).toBe(2019);
    expect(parseConfirmed("fuel_type", "steam", today)).toBeNull();
    expect(parseConfirmed("vin", "ma3ewde1s00123456", today)).toBe("MA3EWDE1S00123456");
  });
});

describe("prefillNewCar", () => {
  const makes = [
    { id: "m1", name: "Maruti Suzuki" },
    { id: "m2", name: "Hyundai" },
    { id: "m3", name: "Tata" },
  ];
  const blank = {
    document: "registration_certificate" as const,
    registration_no: null, vin: null, make: null, model: null, fuel_type: null, manufacture_year: null,
    registration_date: null, insurer: null, policy_number: null, insurance_expiry: null, puc_expiry: null,
    battery_brand: null, battery_manufactured: null, battery_warranty_until: null, unclear: null,
  };

  it("fills the form from an RC and matches the make", () => {
    const r = prefillNewCar(
      { ...blank, registration_no: "TN 37 BC 9453", make: "MARUTI SUZUKI INDIA LTD", model: "SWIFT VXI", fuel_type: "petrol", manufacture_year: 2019 },
      makes,
      "2026-12-21",
    );
    expect(r.values).toEqual({ plate: "TN37BC9453", makeId: "m1", model: "SWIFT VXI", fuel: "petrol", year: "2019" });
    expect(r.warnings).toEqual([]);
  });

  it("matches a make by its first word and skips bad values", () => {
    const r = prefillNewCar({ ...blank, make: "Hyundai Motor India", vin: "ABC", insurance_expiry: "2027-02-30" }, makes, "2026-12-21");
    expect(r.values).toEqual({ makeId: "m2" });
    expect(r.warnings[0]).toMatch(/isn't a valid 17-character VIN/);
  });
});
