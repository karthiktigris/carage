import { describe, expect, it } from "vitest";
import { daysUntil, formatPhone, formatPlate, istLocalToIso, todayInIndia } from "./index";

describe("formatPlate", () => {
  it("spaces standard and Bharat series plates", () => {
    expect(formatPlate("TN38AX0174")).toBe("TN 38 AX 0174");
    expect(formatPlate("TN40J5680")).toBe("TN 40 J 5680");
    expect(formatPlate("KA011234")).toBe("KA 01 1234");
    expect(formatPlate("24BH7640F")).toBe("24 BH 7640 F");
  });
  it("leaves odd plates alone", () => {
    expect(formatPlate("SANTRO")).toBe("SANTRO");
  });
});

describe("dates in IST", () => {
  it("uses the Indian date just after midnight IST", () => {
    expect(todayInIndia(new Date("2026-12-19T19:00:00Z"))).toBe("2026-12-20");
  });
  it("counts days to a due date", () => {
    const now = new Date("2026-12-20T06:00:00Z");
    expect(daysUntil("2026-12-30", now)).toBe(10);
    expect(daysUntil("2026-12-19", now)).toBe(-1);
  });
  it("reads datetime-local input as IST", () => {
    expect(istLocalToIso("2026-12-20T17:30")).toBe("2026-12-20T12:00:00.000Z");
    expect(istLocalToIso("bad")).toBeNull();
  });
});

describe("formatPhone", () => {
  it("groups ten digits", () => {
    expect(formatPhone("9876543210")).toBe("98765 43210");
  });
});
