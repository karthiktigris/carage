import { describe, expect, it } from "vitest";
import { checkEntry } from "./entry";

const ids = { clientId: "51000000-0000-4000-8000-000000000001", carId: "61000000-0000-4000-8000-000000000001" };

describe("checkEntry", () => {
  it("accepts a fuel fill typed with commas and a rupee sign", () => {
    const r = checkEntry({ ...ids, kind: "fuel", on: "2026-12-20", odometerKm: "42,616", quantity: "25.4", unit: "l", amount: "₹2,640", fullTank: true }, "2026-12-20");
    expect(r).toEqual({ ok: true, entry: expect.objectContaining({ odometerKm: 42616, amount: 2640, quantity: 25.4, fullTank: true, charger: null }) });
  });
  it("keeps the charger only for charging", () => {
    const r = checkEntry({ ...ids, kind: "fuel", on: "2026-12-20", quantity: "30", unit: "kwh", amount: "300", charger: "home" }, "2026-12-20");
    expect(r.ok && r.entry.kind === "fuel" && r.entry.charger).toBe("home");
  });
  it("rejects future dates, bad amounts and unknown categories", () => {
    const r = checkEntry({ ...ids, kind: "expense", on: "2026-12-21", amount: "abc", category: "snacks" }, "2026-12-20");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["amount", "category", "on"]);
  });
  it("rejects entries without proper ids", () => {
    expect(checkEntry({ kind: "expense", clientId: "x", carId: "y", on: "2026-12-20", amount: 1, category: "wash" }, "2026-12-20").ok).toBe(false);
  });
});
