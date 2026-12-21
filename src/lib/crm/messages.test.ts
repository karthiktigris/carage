import { describe, expect, it } from "vitest";
import {
  canMessage,
  dueLabel,
  firstName,
  followUpMessage,
  lapsedRange,
  mailtoLink,
  sinceLabel,
  telLink,
  whatsappLink,
} from "./messages";

describe("firstName", () => {
  it("takes the first word and tidies all-caps imports", () => {
    expect(firstName("Ravi Kumar")).toBe("Ravi");
    expect(firstName("DINESH")).toBe("Dinesh");
    expect(firstName("  ")).toBeNull();
    expect(firstName("K. Suresh")).toBeNull();
    expect(firstName(null)).toBeNull();
  });
});

describe("followUpMessage", () => {
  const base = { customerName: "SURESH BABU", outletName: "Carage Coimbatore", registrationNo: "TN38AX0174", vehicleName: "Maruti Swift" };
  it("names the car, plate and date", () => {
    const text = followUpMessage({ ...base, kind: "service_due", date: "2027-01-05" });
    expect(text).toContain("Hi Suresh, this is Carage Coimbatore.");
    expect(text).toContain("Maruti Swift (TN 38 AX 0174)");
    expect(text).toContain("5 Jan 2027");
  });
  it("words an overdue service in the past", () => {
    const text = followUpMessage({ ...base, kind: "service_due", date: "2026-11-20", today: "2026-12-20" });
    expect(text).toContain("was due for its periodic service on 20 Nov 2026");
  });
  it("has wording for every kind", () => {
    for (const kind of ["post_service", "lapsed", "insurance_renewal", "puc_renewal"] as const) {
      expect(followUpMessage({ ...base, kind })).toMatch(/^Hi Suresh, this is Carage Coimbatore\. .+/);
    }
  });
  it("falls back when the name or car is missing", () => {
    expect(followUpMessage({ kind: "lapsed", customerName: "", outletName: "Carage" })).toBe(
      "Hello, this is Carage. It's been a while since we saw your car. If it's due for a service or anything needs a look, reply here and we'll book you in.",
    );
  });
});

describe("links", () => {
  it("builds a wa.me link only for a valid Indian mobile", () => {
    expect(whatsappLink("9876543210", "Hi & bye")).toBe("https://wa.me/919876543210?text=Hi%20%26%20bye");
    expect(whatsappLink("12345", "x")).toBeNull();
    expect(whatsappLink(null, "x")).toBeNull();
  });
  it("builds tel and mailto links", () => {
    expect(telLink("9876543210")).toBe("tel:+919876543210");
    expect(mailtoLink("a@b.in", "Service", "Hi there")).toBe("mailto:a%40b.in?subject=Service&body=Hi%20there");
    expect(mailtoLink("", "s", "b")).toBeNull();
  });
});

describe("canMessage", () => {
  it("needs a yes for reminders, and a no always wins", () => {
    expect(canMessage(null, false, "service_due")).toBe(false);
    expect(canMessage(null, true, "service_due")).toBe(true);
    expect(canMessage(true, false, "lapsed")).toBe(true);
    expect(canMessage(false, true, "service_due")).toBe(false);
  });
  it("lets a post-service check go to someone who opted in to updates", () => {
    expect(canMessage(false, true, "post_service")).toBe(true);
    expect(canMessage(null, false, "post_service")).toBe(false);
  });
});

describe("lapsed buckets and labels", () => {
  it("turns a bucket into a last-visit range", () => {
    expect(lapsedRange("6-12", "2026-12-20")).toEqual({ from: "2025-12-20", before: "2026-06-20" });
    expect(lapsedRange("12-18", "2026-12-20")).toEqual({ from: "2025-06-20", before: "2025-12-20" });
    expect(lapsedRange("18+", "2026-12-20")).toEqual({ from: null, before: "2025-06-20" });
  });
  it("says how long ago", () => {
    expect(sinceLabel("2026-12-20", "2026-12-20")).toBe("today");
    expect(sinceLabel("2026-12-10", "2026-12-20")).toBe("10 days ago");
    expect(sinceLabel("2026-09-20", "2026-12-20")).toBe("3 months ago");
    expect(sinceLabel("2025-08-21", "2026-12-20")).toBe("1 year 3 months ago");
    expect(sinceLabel("2024-12-20", "2026-12-20")).toBe("2 years ago");
  });
  it("labels due dates", () => {
    expect(dueLabel(0)).toBe("Due today");
    expect(dueLabel(1)).toBe("Due tomorrow");
    expect(dueLabel(6)).toBe("Due in 6 days");
    expect(dueLabel(-1)).toBe("Overdue by 1 day");
    expect(dueLabel(-30)).toBe("Overdue by 30 days");
  });
});
