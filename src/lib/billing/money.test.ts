import { describe, expect, it } from "vitest";
import { compareToLastMonth, dueBucket, monthWindows, summarizeMoney } from "./money";

describe("monthWindows", () => {
  it("lines up the same days last month", () => {
    expect(monthWindows("2026-12-20")).toEqual({ thisStart: "2026-12-01", lastStart: "2026-11-01", lastSameDay: "2026-11-20" });
    expect(monthWindows("2027-03-31")).toEqual({ thisStart: "2027-03-01", lastStart: "2027-02-01", lastSameDay: "2027-02-28" });
    expect(monthWindows("2027-01-05").lastStart).toBe("2026-12-01");
  });
});

describe("summarizeMoney", () => {
  const today = "2026-12-20";
  const invoices = [
    { invoiceDate: "2026-12-20", total: 4249, due: 1249 },
    { invoiceDate: "2026-12-18", total: 1000, due: 0 },
    { invoiceDate: "2026-12-05", total: 2000, due: 500 },
    { invoiceDate: "2026-10-01", total: 3000, due: 3000 },
    { invoiceDate: "2026-11-15", total: 5000, due: 0 },
    { invoiceDate: "2026-11-25", total: 9000, due: 0 },
  ];
  const payments = [
    { paidOn: "2026-12-20", amount: 2000, method: "upi" },
    { paidOn: "2026-12-20", amount: 1000, method: "cash" },
    { paidOn: "2026-12-20", amount: 500, method: "upi" },
    { paidOn: "2026-12-19", amount: 700, method: "card" },
  ];
  const s = summarizeMoney(invoices, payments, today);

  it("counts today's bills and collections by method", () => {
    expect(s.billedToday).toEqual({ amount: 4249, count: 1 });
    expect(s.collectedToday).toEqual({ amount: 3500, byMethod: [{ method: "upi", amount: 2500 }, { method: "cash", amount: 1000 }] });
  });
  it("ages what is still owed", () => {
    expect(s.dues).toEqual({ amount: 4749, count: 3, buckets: { "0_7": 1249, "8_30": 500, over_30: 3000 } });
    expect(dueBucket("2026-12-13", today)).toBe("0_7");
    expect(dueBucket("2026-12-12", today)).toBe("8_30");
  });
  it("compares the month so far with the same days last month", () => {
    expect(s.monthToDate).toEqual({ amount: 7249, lastMonthSameDays: 5000 });
    expect(compareToLastMonth(s.monthToDate)).toBe("+45% on the same days last month");
    expect(compareToLastMonth({ amount: 10, lastMonthSameDays: 0 })).toBeNull();
  });
});
