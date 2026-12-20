import { describe, expect, it } from "vitest";
import { dateReminders, dueLabel, planReminders, urgencyFor } from "./reminders";

const now = new Date("2026-12-20T06:00:00Z");

describe("urgencyFor", () => {
  it("bands days left", () => {
    expect(urgencyFor(-1)).toBe("overdue");
    expect(urgencyFor(0)).toBe("due");
    expect(urgencyFor(30)).toBe("due");
    expect(urgencyFor(45)).toBe("soon");
    expect(urgencyFor(200)).toBe("later");
  });
});

describe("dueLabel", () => {
  it("reads naturally", () => {
    expect(dueLabel(-18)).toBe("18 days overdue");
    expect(dueLabel(0)).toBe("Today");
    expect(dueLabel(45)).toBe("45 days");
  });
});

describe("dateReminders", () => {
  it("sorts the most urgent first and skips blanks", () => {
    const r = dateReminders(
      { nextServiceDueOn: "2027-01-12", insuranceExpiryOn: "2027-02-03", pucExpiryOn: "2026-12-02", batteryFittedOn: "2023-06-15" },
      now,
    );
    expect(r.map((x) => x.kind)).toEqual(["battery", "puc", "service", "insurance"]);
    expect(r[0].urgency).toBe("overdue");
    expect(dateReminders({ nextServiceDueOn: null, insuranceExpiryOn: null, pucExpiryOn: null, batteryFittedOn: null }, now)).toEqual([]);
  });
});

describe("planReminders", () => {
  it("shows due and overdue plan items, by km when that comes first", () => {
    const base = { why: "", source: "typical" as const, lastDoneOn: "2026-01-14", lastDoneKm: 31950, insight: null };
    const r = planReminders([
      { ...base, key: "engine_oil", title: "Engine oil", dueKm: 41950, dueOn: "2027-01-14", kmLeft: -230, daysLeft: 25, urgency: "overdue" },
      { ...base, key: "coolant", title: "Coolant", dueKm: 80000, dueOn: "2030-01-01", kmLeft: 37000, daysLeft: 1100, urgency: "later" },
    ]);
    expect(r).toHaveLength(1);
    expect(r[0].detail).toBe("Was due at 41,950 km");
    expect(r[0].date).toBeNull();
  });

  it("does not count days overdue for an item with no record", () => {
    const r = planReminders([
      { why: "", source: "typical", lastDoneOn: null, lastDoneKm: null, insight: null, key: "coolant", title: "Coolant", dueKm: null, dueOn: "2023-07-01", kmLeft: null, daysLeft: -1269, urgency: "overdue" },
    ]);
    expect(r[0].detail).toBe("No record of this yet. Worth a check at your next service");
    expect(r[0].date).toBeNull();
  });
});
