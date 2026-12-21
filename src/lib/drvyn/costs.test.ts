import { describe, expect, it } from "vitest";
import type { HistoryVisit } from "./car";
import { allSpend, averageEfficiency, mileage, summarise, toCsv, type Expense, type FuelLog } from "./costs";

const fill = (on: string, km: number, q: number, full = true, unit: FuelLog["unit"] = "l"): FuelLog => ({
  id: on + km, filled_on: on, odometer_km: km, quantity: q, unit, amount: q * 104, full_tank: full, charger: null, note: null,
});

describe("mileage", () => {
  it("measures between full fills, counting part fills toward the next", () => {
    const pts = mileage([fill("2026-11-01", 41000, 30), fill("2026-11-15", 41200, 10, false), fill("2026-12-01", 41744, 22)]);
    expect(pts).toEqual([{ on: "2026-12-01", km: 744, quantity: 32, efficiency: 23.3, unit: "l" }]);
  });
  it("keeps fuels apart and skips logs without odometer", () => {
    const logs = [fill("2026-11-01", 1000, 8, true, "kg"), fill("2026-11-10", 1200, 10, true, "kg"), { ...fill("2026-11-12", 0, 5), odometer_km: null }];
    expect(mileage(logs).map((p) => p.unit)).toEqual(["kg"]);
    expect(averageEfficiency(mileage(logs))).toBe(20);
    expect(averageEfficiency([])).toBeNull();
  });
});

const visit: HistoryVisit = {
  job_id: "j", opened_at: "2026-10-12T05:00:00Z", workshop_name: "Carage, Saibaba Colony", job_no: "RO1", odometer_km: 41020,
  department: "GENERAL", status: "invoiced", customer_remark: null, total_amount: 1180, own_visit: true, labour: ["Alignment"], parts: [],
};
const earlier: HistoryVisit = { ...visit, job_id: "k", own_visit: false, total_amount: null };
const expense = (on: string, category: Expense["category"], amount: number, note: string | null = null): Expense => ({
  id: on, spent_on: on, category, amount, odometer_km: null, note,
});

describe("summarise", () => {
  const spend = allSpend([fill("2026-12-01", 41744, 22)], [expense("2026-02-03", "insurance", 7450), expense("2026-12-15", "tolls", 500)], [visit, earlier]);

  it("groups spend, leaves out an earlier owner's bills and works out cost per km", () => {
    const s = summarise(spend, [{ on: "2026-01-14", km: 31950 }, { on: "2026-12-18", km: 42180 }], "2026-01-01", "2026-12-31");
    expect(s.total).toBe(22 * 104 + 7450 + 500 + 1180);
    expect(s.byGroup.map((g) => g.group)).toEqual(["fuel", "workshop", "insurance", "other"]);
    expect(s.kmDriven).toBe(10230);
    expect(s.perKm).toBe(Math.round(((22 * 104 + 7450 + 500 + 1180) / 10230) * 100) / 100);
    expect(s.months.map((m) => m.month)).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
    expect(s.months[3].amount).toBe(1180);
  });

  it("has no cost per km without two readings", () => {
    expect(summarise(spend, [], "2026-01-01", "2026-12-31").perKm).toBeNull();
  });
});

describe("toCsv", () => {
  it("lists everything by date and neutralises formulas", () => {
    const csv = toCsv("TN37BC9453", [fill("2026-12-01", 41744, 22)], [expense("2026-12-15", "tolls", 500, "=HYPERLINK(\"x\")")], [visit]);
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).toBe("# TN37BC9453");
    expect(lines[1]).toBe("Date,Type,Detail,Odometer (km),Quantity,Unit,Amount (Rs),Notes");
    expect(lines[2].startsWith("2026-10-12,Workshop visit,")).toBe(true);
    expect(lines[4]).toBe(`2026-12-15,Expense,Tolls and FASTag,,,,500,"'=HYPERLINK(""x"")"`);
  });
});
