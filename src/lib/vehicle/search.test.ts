import { describe, expect, it } from "vitest";
import { parseLookupQuery } from "./search";

describe("parseLookupQuery", () => {
  it("treats a full mobile as a phone search", () => {
    expect(parseLookupQuery("+91 98421 92638")).toEqual({ plate: null, phone: "9842192638", vin: "9842192638", name: null });
  });
  it("treats a short number as a plate tail and phone fragment", () => {
    expect(parseLookupQuery("0174")).toEqual({ plate: "0174", phone: "0174", vin: null, name: null });
  });
  it("normalises a plate", () => {
    const q = parseLookupQuery("tn 38 ax-0174");
    expect(q.plate).toBe("TN38AX0174");
    expect(q.name).toBeNull();
    expect(q.vin).toBe("TN38AX0174");
  });
  it("searches names and plates for words", () => {
    const q = parseLookupQuery("Suresh babu");
    expect(q.name).toBe("Suresh babu");
    expect(q.plate).toBe("SURESHBABU");
    expect(q.vin).toBeNull();
  });
  it("strips characters that could break a filter", () => {
    expect(parseLookupQuery("Ravi, (Kumar)%").name).toBe("Ravi Kumar");
  });
  it("ignores one character", () => {
    expect(parseLookupQuery("a")).toEqual({ plate: null, phone: null, vin: null, name: null });
  });
});
