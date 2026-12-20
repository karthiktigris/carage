import { describe, expect, it } from "vitest";
import { can, manageableRoles, ROLES, isRole } from "./roles";

describe("can", () => {
  it("lets technicians update only their assigned jobs, never read billing or customers", () => {
    expect(can("technician", "jobs.updateAssignedStatus")).toBe(true);
    expect(can("technician", "jobs.readAll")).toBe(false);
    expect(can("technician", "customers.read")).toBe(false);
    expect(can("technician", "billing.read")).toBe(false);
  });

  it("lets accounts bill but not create customers", () => {
    expect(can("accounts", "invoices.write")).toBe(true);
    expect(can("accounts", "customers.write")).toBe(false);
  });

  it("gives viewers read access only", () => {
    expect(can("viewer", "customers.read")).toBe(true);
    for (const p of ["customers.write", "jobs.write", "invoices.write", "payments.write", "team.manage"] as const) {
      expect(can("viewer", p)).toBe(false);
    }
  });

  it("keeps outlet settings with owners", () => {
    expect(ROLES.filter((r) => can(r, "workshop.settings"))).toEqual(["owner"]);
  });

  it("denies everything without a role", () => {
    expect(can(null, "customers.read")).toBe(false);
  });
});

describe("manageableRoles", () => {
  it("lets managers manage only roles below manager", () => {
    expect(manageableRoles("manager")).toEqual(["advisor", "technician", "accounts", "viewer"]);
    expect(manageableRoles("owner")).toEqual([...ROLES]);
    expect(manageableRoles("advisor")).toEqual([]);
  });
});

describe("isRole", () => {
  it("accepts only known roles", () => {
    expect(isRole("advisor")).toBe(true);
    expect(isRole("admin")).toBe(false);
  });
});
