import { describe, expect, it } from "vitest";
import type { HistoryVisit } from "./car";
import { buildPlan, lastDone, scheduleFor, type ScheduleItem } from "./plan";

const row = (p: Partial<ScheduleItem>): ScheduleItem => ({
  item_key: "engine_oil", title: "Engine oil", make_id: null, model_id: null, fuel_type: null,
  interval_km: 10000, interval_months: 12, match_pattern: "engine oil|\\mpms\\M", why: "", source: "typical", sort: 10, ...p,
});

const SCHEDULE = [
  row({}),
  row({ item_key: "spark_plugs", title: "Spark plugs", fuel_type: "petrol", interval_km: 40000, interval_months: null, match_pattern: "spark plug", sort: 40 }),
  row({ item_key: "spark_plugs", title: "Not needed", fuel_type: "electric", interval_km: 999999, interval_months: null, match_pattern: "^$", sort: 999 }),
  row({ item_key: "engine_oil", title: "Swift oil", make_id: "m", model_id: "swift", interval_km: 10000 }),
];

const visit = (on: string, km: number, labour: string[], parts: string[] = []): HistoryVisit => ({
  job_id: on, opened_at: `${on}T10:00:00Z`, workshop_name: "W", job_no: null, odometer_km: km, department: "GENERAL",
  status: "invoiced", customer_remark: null, total_amount: 0, own_visit: true, labour, parts,
});

describe("scheduleFor", () => {
  it("picks the model row over the general one", () => {
    const s = scheduleFor({ make_id: "m", model_id: "swift", fuel_type: "petrol", manufacture_year: 2019 }, SCHEDULE);
    expect(s.map((x) => x.title)).toEqual(["Swift oil", "Spark plugs"]);
  });
  it("drops items an electric car doesn't need, and fuel items when fuel is unknown", () => {
    expect(scheduleFor({ make_id: null, model_id: null, fuel_type: "electric", manufacture_year: null }, SCHEDULE).map((x) => x.item_key)).toEqual(["engine_oil"]);
    expect(scheduleFor({ make_id: null, model_id: null, fuel_type: null, manufacture_year: null }, SCHEDULE).map((x) => x.item_key)).toEqual(["engine_oil"]);
  });
});

describe("lastDone", () => {
  it("matches whole words and takes the latest visit", () => {
    const v = [visit("2025-01-10", 20000, ["PMS"]), visit("2026-01-14", 31950, ["General check"], ["ENGINE OIL 3.5L"]), visit("2026-05-01", 35000, ["Upms fix"])];
    expect(lastDone("engine oil|\\mpms\\M", v)?.odometer_km).toBe(31950);
  });
});

describe("buildPlan", () => {
  const car = { make_id: null, model_id: null, fuel_type: "petrol", manufacture_year: 2019 };
  const now = new Date("2026-12-20T06:00:00Z");

  it("works out due km and date from the last time it was done", () => {
    const plan = buildPlan(car, SCHEDULE, [visit("2026-01-14", 31950, ["PMS"])], 42180, [], now);
    const oil = plan.find((p) => p.key === "engine_oil")!;
    expect(oil.dueKm).toBe(41950);
    expect(oil.dueOn).toBe("2027-01-14");
    expect(oil.kmLeft).toBe(-230);
    expect(oil.urgency).toBe("overdue");
  });

  it("treats a never-done item as due from zero and adds the network figure", () => {
    const plan = buildPlan(car, SCHEDULE, [], 42180, [{ item_key: "spark_plugs", cars: 12, median_first_km: 41500, model_label: "Swift" }], now);
    const plugs = plan.find((p) => p.key === "spark_plugs")!;
    expect(plugs.lastDoneOn).toBeNull();
    expect(plugs.kmLeft).toBe(40000 - 42180);
    expect(plugs.insight).toContain("Swifts at Carage workshops first needed this at about 42,000 km (12 cars)");
  });

  it("is 'later' when far off", () => {
    const plan = buildPlan(car, SCHEDULE, [visit("2026-12-01", 42000, ["PMS"])], 42180, [], now);
    expect(plan.find((p) => p.key === "engine_oil")!.urgency).toBe("later");
  });
});
