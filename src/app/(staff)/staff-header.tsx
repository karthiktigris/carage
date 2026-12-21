import { Icon, Logo } from "@/components/icons";
import { getStaffContext } from "@/lib/auth/dal";
import { ROLE_LABELS } from "@/lib/auth/roles";
import { signOut } from "@/app/login/actions";
import { switchOutlet } from "./actions";

export async function StaffHeader() {
  const { user, outlets, active } = await getStaffContext();
  const who = user.phone ? `+${user.phone}` : user.email;
  return (
    <header className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line bg-surface px-4 py-2.5 md:px-8 print:hidden">
      <div className="flex min-w-0 items-center gap-3">
        <span className="rounded-[10px] bg-navy p-0.5 md:hidden">
          <Logo size={36} />
        </span>
        {outlets.length > 1 && active ? (
          <form action={switchOutlet} className="flex items-center gap-2">
            <label htmlFor="outlet" className="sr-only">Outlet</label>
            <select id="outlet" name="workshopId" defaultValue={active.workshopId} className="field min-h-11 w-auto py-0 font-semibold">
              {outlets.map((o) => (
                <option key={o.workshopId} value={o.workshopId}>{o.name}</option>
              ))}
            </select>
            <button className="btn-secondary btn-sm">Switch</button>
          </form>
        ) : (
          active && (
            <span className="flex items-center gap-2 truncate font-semibold">
              <Icon name="store" size={18} className="shrink-0 text-muted" />
              {active.name}
            </span>
          )
        )}
      </div>
      <div className="flex items-center gap-2 text-sm">
        {active && <span className="chip bg-primary-soft text-primary">{ROLE_LABELS[active.role]}</span>}
        <span className="hidden text-muted sm:inline">{who}</span>
        <form action={signOut}>
          <button className="btn-link gap-1.5 text-muted hover:text-ink" aria-label="Sign out">
            <Icon name="logout" size={18} />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </form>
      </div>
    </header>
  );
}

export function StaffHeaderFallback() {
  return <div className="h-16 border-b border-line bg-surface" />;
}
