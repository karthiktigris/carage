import { describe, expect, it } from "vitest";
import { isStandardRegistration, normalizeRegistration } from "./registration";

describe("registration", () => {
  it("normalises", () => {
    expect(normalizeRegistration("tn 38 ax-0174")).toBe("TN38AX0174");
  });

  it("recognises standard and Bharat-series plates", () => {
    expect(isStandardRegistration("TN38AX0174")).toBe(true);
    expect(isStandardRegistration("TN40J5680")).toBe(true);
    expect(isStandardRegistration("24BH7640F")).toBe(true);
    expect(isStandardRegistration("SANTRO")).toBe(false);
  });
});
