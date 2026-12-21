import { describe, expect, it } from "vitest";
import { parseLooseScan } from "./scan-json";

describe("parseLooseScan", () => {
  it("reads JSON wrapped in prose and a code fence", () => {
    const r = parseLooseScan('Here you go:\n```json\n{"document":"insurance_policy","registration_no":"TN37BC9453","insurance_expiry":"2027-02-03"}\n```');
    expect(r?.document).toBe("insurance_policy");
    expect(r?.registration_no).toBe("TN37BC9453");
    expect(r?.insurance_expiry).toBe("2027-02-03");
    expect(r?.vin).toBeNull();
  });

  it("drops invalid fields instead of failing the whole answer", () => {
    const r = parseLooseScan('{"document":"passport","fuel_type":"Diesel","manufacture_year":"2019","vin":"N/A","make":{"x":1}}');
    expect(r?.document).toBe("other");
    expect(r?.fuel_type).toBe("diesel");
    expect(r?.manufacture_year).toBe(2019);
    expect(r?.vin).toBeNull();
    expect(r?.make).toBeNull();
  });

  it("handles braces inside strings", () => {
    const r = parseLooseScan('{"document":"other","unclear":"stamp says {void}"} trailing');
    expect(r?.unclear).toBe("stamp says {void}");
  });

  it("returns null when there is no JSON", () => {
    expect(parseLooseScan("I can't read this image.")).toBeNull();
    expect(parseLooseScan("{not json}")).toBeNull();
  });
});
