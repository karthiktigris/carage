import { describe, expect, it } from "vitest";
import { checkVin, hasValidCheckDigit, isWellFormedVin, normalizeVin } from "./vin";

describe("vin", () => {
  it("normalises spacing and case", () => {
    expect(normalizeVin(" 1hgcm8-2633a 004352 ")).toBe("1HGCM82633A004352");
  });

  it("rejects I, O and Q and wrong lengths", () => {
    expect(isWellFormedVin("1HGCM82633A00435")).toBe(false);
    expect(isWellFormedVin("1HGCM82633AO04352")).toBe(false);
    expect(checkVin("MA3EWDE1S00I12345")).toEqual({ ok: false, vin: "MA3EWDE1S00I12345", reason: "characters" });
    expect(checkVin("MA3")).toEqual({ ok: false, vin: "MA3", reason: "length" });
  });

  it("validates the check digit", () => {
    expect(hasValidCheckDigit("1HGCM82633A004352")).toBe(true);
    expect(hasValidCheckDigit("1HGCM82623A004352")).toBe(false);
  });

  it("accepts a well-formed VIN whose check digit doesn't match, with a warning flag", () => {
    expect(checkVin("MA3EWDE1S00123456")).toEqual({ ok: true, vin: "MA3EWDE1S00123456", checkDigitValid: false });
  });
});
