import { describe, expect, it } from "vitest";
import { financialYearLabel, formatMoney, invoiceTotals, isInterstate, lineAmounts, parseAmount, rupeesInWords } from "./gst";

describe("lineAmounts (same cases as supabase/tests/billing_test.sql)", () => {
  it("backs GST out of an MRP price", () => {
    expect(lineAmounts({ qty: 1, rate: 590, taxRate: 18, includesTax: true })).toEqual({ taxable: 500, tax: 90, total: 590 });
  });
  it("adds GST on top of labour", () => {
    expect(lineAmounts({ qty: 1, rate: 2500, discount: 100, taxRate: 18, includesTax: false })).toEqual({ taxable: 2400, tax: 432, total: 2832 });
  });
  it("rounds half away from zero like PostgreSQL", () => {
    expect(lineAmounts({ qty: 1.5, rate: 333.33, taxRate: 28, includesTax: true })).toEqual({ taxable: 390.63, tax: 109.37, total: 500 });
    expect(lineAmounts({ qty: 1, rate: 100.5, taxRate: 18, includesTax: false })).toEqual({ taxable: 100.5, tax: 18.09, total: 118.59 });
  });
  it("treats a missing GST rate as zero", () => {
    expect(lineAmounts({ qty: 2, rate: 50, taxRate: null, includesTax: false })).toEqual({ taxable: 100, tax: 0, total: 100 });
  });
});

describe("invoiceTotals", () => {
  const lines = [
    lineAmounts({ qty: 2, rate: 590, taxRate: 18, includesTax: true }),
    lineAmounts({ qty: 1, rate: 2500, taxRate: 18, includesTax: false }),
    lineAmounts({ qty: 1, rate: 100.5, taxRate: 18, includesTax: false }),
  ];
  it("splits CGST and SGST and rounds to the rupee", () => {
    const t = invoiceTotals(lines, false);
    expect(t).toMatchObject({ tax: 648.09, igst: 0, exact: 4248.59, roundOff: 0.41, total: 4249 });
    expect(t.cgst + t.sgst).toBeCloseTo(648.09, 2);
  });
  it("uses IGST between states", () => {
    expect(invoiceTotals(lines, true)).toMatchObject({ cgst: 0, sgst: 0, igst: 648.09 });
  });
});

describe("helpers", () => {
  it("knows interstate supplies", () => {
    expect(isInterstate("33", "29ABCDE1234F1Z5")).toBe(true);
    expect(isInterstate("33", "33ABCDE1234F1Z5")).toBe(false);
    expect(isInterstate("33", null)).toBe(false);
    expect(isInterstate(null, "29ABCDE1234F1Z5")).toBe(false);
  });
  it("labels financial years", () => {
    expect(financialYearLabel("2026-12-20")).toBe("26-27");
    expect(financialYearLabel("2027-03-31")).toBe("26-27");
    expect(financialYearLabel("2099-04-01")).toBe("99-00");
  });
  it("writes rupees in words", () => {
    expect(rupeesInWords(4249)).toBe("Rupees Four Thousand Two Hundred Forty Nine Only");
    expect(rupeesInWords(1250000)).toBe("Rupees Twelve Lakh Fifty Thousand Only");
    expect(rupeesInWords(21500300)).toBe("Rupees Two Crore Fifteen Lakh Three Hundred Only");
  });
  it("formats money, negatives with a minus sign", () => {
    expect(formatMoney(1180.5)).toBe("₹1,180.50");
    expect(formatMoney(-0.2)).toBe("−₹0.20");
  });
  it("parses amounts", () => {
    expect(parseAmount("1,180.50")).toBe(1180.5);
    expect(parseAmount("abc")).toBeNull();
  });
});
