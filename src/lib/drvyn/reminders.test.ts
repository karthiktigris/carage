import { describe, expect, it } from "vitest";
import { dateReminders, dueLabel, urgencyFor } from "./reminders";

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
