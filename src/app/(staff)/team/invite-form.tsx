"use client";

import { useActionState } from "react";
import { ROLE_LABELS, type Role } from "@/lib/auth/roles";
import { inviteMember, type TeamActionState } from "./actions";

type Employee = { id: string; name: string };

export function InviteForm({ roles, employees }: { roles: Role[]; employees: Employee[] }) {
  const [state, action, pending] = useActionState<TeamActionState, FormData>(inviteMember, {});
  const field = "rounded-md border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <label className="flex flex-col gap-1 text-sm font-medium">
        Mobile number or email
        <input name="identifier" required className={field} placeholder="98765 43210" />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Name
        <input name="displayName" className={field} placeholder="Ravi" />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Role
        <select name="role" defaultValue="advisor" className={field}>
          {roles.map((r) => (
            <option key={r} value={r}>{ROLE_LABELS[r]}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Staff record (needed for technicians)
        <select name="employeeId" defaultValue="" className={field}>
          <option value="">None</option>
          {employees.map((e) => (
            <option key={e.id} value={e.id}>{e.name}</option>
          ))}
        </select>
      </label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button disabled={pending} className="rounded-md bg-zinc-900 px-4 py-2 font-medium text-white disabled:opacity-60 dark:bg-white dark:text-zinc-900">
          {pending ? "Inviting…" : "Invite"}
        </button>
        {state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
        {state.notice && <p className="text-sm text-green-700 dark:text-green-400">{state.notice}</p>}
      </div>
    </form>
  );
}
