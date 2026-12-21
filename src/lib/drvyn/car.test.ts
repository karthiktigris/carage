import { describe, expect, it } from "vitest";
import { bestOdometer, laterDate, safeNext, type OwnerCar } from "./car";

const car = (km: number | null, on: string | null) => ({ odometer_km: km, odometer_recorded_on: on }) as OwnerCar;

describe("bestOdometer", () => {
  it("takes the later reading", () => {
    const facts = { workshop_odometer_km: 41020, workshop_odometer_on: "2026-10-12" } as never;
    expect(bestOdometer(car(42180, "2026-12-18"), facts)).toEqual({ km: 42180, on: "2026-12-18" });
    expect(bestOdometer(car(40000, "2026-09-01"), facts)).toEqual({ km: 41020, on: "2026-10-12" });
    expect(bestOdometer(car(null, null), facts)).toEqual({ km: 41020, on: "2026-10-12" });
    expect(bestOdometer(car(500, "2026-01-01"), null)).toEqual({ km: 500, on: "2026-01-01" });
  });
});

describe("laterDate", () => {
  it("picks the later date and copes with blanks", () => {
    expect(laterDate("2027-02-03", "2026-02-03")).toBe("2027-02-03");
    expect(laterDate(null, "2026-02-03")).toBe("2026-02-03");
    expect(laterDate(null, null)).toBeNull();
  });
});

describe("safeNext", () => {
  it("only allows owner app paths", () => {
    expect(safeNext("/drvyn/invite/abc123")).toBe("/drvyn/invite/abc123");
    expect(safeNext("https://evil.example/drvyn")).toBe("/drvyn/garage");
    expect(safeNext("//evil.example")).toBe("/drvyn/garage");
    expect(safeNext("/dashboard")).toBe("/drvyn/garage");
    expect(safeNext(null)).toBe("/drvyn/garage");
  });
});
