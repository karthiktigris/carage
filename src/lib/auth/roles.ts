// What each role can do inside an outlet. The database enforces the same
// rules with row-level security (supabase/migrations/*_auth_roles.sql); this
// copy only decides what the app shows, so keep the two in step.

export const ROLES = ["owner", "manager", "advisor", "technician", "accounts", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Owner",
  manager: "Manager",
  advisor: "Service advisor",
  technician: "Technician",
  accounts: "Accounts",
  viewer: "Viewer",
};

export const ROLE_SUMMARIES: Record<Role, string> = {
  owner: "Everything, including the team and outlet settings.",
  manager: "Runs the outlet: all records, price lists, deletions, and staff logins below manager.",
  advisor: "Customers, vehicles, job cards, estimates and approvals. Can collect payments.",
  technician: "Only the job cards assigned to them. Can update job status and notes.",
  accounts: "Reads everything. Raises invoices, records payments and manages suppliers.",
  viewer: "Reads everything, changes nothing.",
};

export const PERMISSIONS = [
  "customers.read",
  "customers.write",
  "vehicles.write",
  "jobs.readAll",
  "jobs.write",
  "jobs.updateAssignedStatus",
  "estimates.write",
  "approvals.record",
  "billing.read",
  "invoices.write",
  "invoices.cancel",
  "payments.write",
  "stock.write",
  "masters.write",
  "suppliers.write",
  "records.delete",
  "team.manage",
  "imports.review",
  "workshop.settings",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const office: Role[] = ["owner", "manager", "advisor", "accounts", "viewer"];
const front: Role[] = ["owner", "manager", "advisor"];
const managers: Role[] = ["owner", "manager"];

const GRANTS: Record<Permission, readonly Role[]> = {
  "customers.read": office,
  "customers.write": front,
  "vehicles.write": front,
  "jobs.readAll": office,
  "jobs.write": [...front, "accounts"],
  "jobs.updateAssignedStatus": ["technician"],
  "estimates.write": front,
  "approvals.record": front,
  "billing.read": office,
  "invoices.write": [...managers, "accounts"],
  "invoices.cancel": managers,
  "payments.write": [...front, "accounts"],
  "stock.write": [...managers, "accounts"],
  "masters.write": managers,
  "suppliers.write": [...managers, "accounts"],
  "records.delete": managers,
  "team.manage": managers,
  "imports.review": managers,
  "workshop.settings": ["owner"],
};

export function can(role: Role | null | undefined, permission: Permission): boolean {
  return role != null && GRANTS[permission].includes(role);
}

/** Roles this role may invite, change or remove. */
export function manageableRoles(role: Role | null | undefined): Role[] {
  if (role === "owner") return [...ROLES];
  if (role === "manager") return ["advisor", "technician", "accounts", "viewer"];
  return [];
}

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}
