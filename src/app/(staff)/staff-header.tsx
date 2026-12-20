import Link from "next/link";
import { getStaffContext } from "@/lib/auth/dal";
import { can, ROLE_LABELS } from "@/lib/auth/roles";
import { signOut } from "@/app/login/actions";
import { switchOutlet } from "./actions";

export async function StaffHeader() {
  const { user, outlets, active } = await getStaffContext();
  return (
    <header className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 px-6 py-3 dark:border-zinc-800">
      <nav className="flex items-center gap-4 text-sm">
        <Link href="/dashboard" className="font-semibold">Carage</Link>
        {active && can(active.role, "team.manage") && <Link href="/team">Team</Link>}
      </nav>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {outlets.length > 1 && active && (
          <form action={switchOutlet} className="flex items-center gap-2">
            <label htmlFor="outlet" className="sr-only">Outlet</label>
            <select id="outlet" name="workshopId" defaultValue={active.workshopId} className="rounded-md border border-zinc-300 px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900">
              {outlets.map((o) => (
                <option key={o.workshopId} value={o.workshopId}>{o.name}</option>
              ))}
            </select>
            <button className="rounded-md border border-zinc-300 px-2 py-1 dark:border-zinc-700">Switch</button>
          </form>
        )}
        {active && outlets.length === 1 && <span>{active.name}</span>}
        {active && <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs dark:bg-zinc-800">{ROLE_LABELS[active.role]}</span>}
        <span className="text-zinc-500">{user.phone ? `+${user.phone}` : user.email}</span>
        <form action={signOut}>
          <button className="text-zinc-600 underline dark:text-zinc-400">Sign out</button>
        </form>
      </div>
    </header>
  );
}
