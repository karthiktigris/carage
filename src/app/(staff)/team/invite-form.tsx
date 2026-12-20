"use client";

import { useActionState } from "react";
import { ROLE_LABELS, type Role } from "@/lib/auth/roles";
import { inviteMember, type TeamActionState } from "./actions";

type Employee = { id: string; name: string };

export function InviteForm({ roles, employees }: { roles: Role[]; employees: Employee[] }) {
  const [state, action, pending] = useActionState<TeamActionState, FormData>(inviteMember, {});
    return (
    <form action={action} className="card grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
      <label className="label">
        Mobile number or email
        <input name="identifier" required className="field" placeholder="98765 43210" />
      </label>
      <label className="label">
        Name
        <input name="displayName" className="field" placeholder="Ravi" />
      </label>
      <label className="label">
        Role
        <select name="role" defaultValue="advisor" className="field">
          {roles.map((r) => (
            <option key={r} value={r}>{ROLE_LABELS[r]}</option>
          ))}
        </select>
      </label>
      <label className="label">
        Staff record (needed for technicians)
        <select name="employeeId" defaultValue="" className="field">
          <option value="">None</option>
          {employees.map((e) => (
            <option key={e.id} value={e.id}>{e.name}</option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button disabled={pending} className="btn-primary">
          {pending ? "Inviting…" : "Invite"}
        </button>
        {state.error && <p role="alert" className="text-sm font-medium text-danger-ink">{state.error}</p>}
        {state.notice && <p role="status" className="text-sm font-medium text-success-ink">{state.notice}</p>}
      </div>
    </form>
  );
}
