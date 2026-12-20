import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireActiveOutlet } from "@/lib/auth/dal";
import { can, isRole, manageableRoles, ROLE_LABELS, ROLE_SUMMARIES, ROLES } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { cancelInvite, changeRole, removeMember } from "./actions";
import { InviteForm } from "./invite-form";

export const metadata: Metadata = { title: "Team · Carage" };

export default function TeamPage() {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Team />
    </Suspense>
  );
}

type MemberRow = { user_id: string; role: string; display_name: string | null; email: string | null; phone: string | null };
type InviteRow = { id: string; phone: string | null; email: string | null; role: string; display_name: string | null; created_at: string };

async function Team() {
  const { active, user } = await requireActiveOutlet();
  if (!can(active.role, "team.manage")) redirect("/dashboard");
  const assignable = manageableRoles(active.role);

  const supabase = await createClient();
  const [members, invites, employees] = await Promise.all([
    supabase.rpc("list_workshop_members", { ws: active.workshopId }),
    supabase
      .from("workshop_invites")
      .select("id, phone, email, role, display_name, created_at")
      .eq("workshop_id", active.workshopId)
      .is("accepted_at", null)
      .order("created_at"),
    supabase
      .from("employees")
      .select("id, name")
      .eq("workshop_id", active.workshopId)
      .eq("is_active", true)
      .is("user_id", null)
      .order("name"),
  ]);
  if (members.error) throw new Error(members.error.message);

  return (
    <div className="flex flex-col gap-10">
      <section className="flex flex-col gap-3">
        <h1 className="text-[28px] leading-tight font-semibold">Team at {active.name}</h1>
        <ul className="card divide-y divide-line">
          {(members.data as MemberRow[]).map((m) => {
            const editable = m.user_id !== user.id && isRole(m.role) && assignable.includes(m.role);
            return (
              <li key={m.user_id} className="flex min-h-16 flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div>
                  <p className="font-semibold">{m.display_name ?? m.email ?? (m.phone ? `+${m.phone}` : "Unnamed")}</p>
                  <p className="num text-sm text-muted">{m.phone ? `+${m.phone}` : m.email}</p>
                </div>
                {editable ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <form action={changeRole} className="flex items-center gap-2">
                      <input type="hidden" name="userId" value={m.user_id} />
                      <select name="role" defaultValue={m.role} aria-label="Role" className="field min-h-11 w-auto py-0 text-sm">
                        {assignable.map((r) => (
                          <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                        ))}
                      </select>
                      <button className="btn-secondary btn-sm">Save</button>
                    </form>
                    <form action={removeMember}>
                      <input type="hidden" name="userId" value={m.user_id} />
                      <button className="btn-link-danger">Remove</button>
                    </form>
                  </div>
                ) : (
                  <span className="chip bg-canvas text-ink-soft">{isRole(m.role) ? ROLE_LABELS[m.role] : m.role}{m.user_id === user.id ? " (you)" : ""}</span>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">Invite someone</h2>
        <p className="text-muted">
          They sign in with this mobile number or email and get the role straight away. Link technicians to their
          staff record so they see the job cards assigned to them.
        </p>
        <InviteForm roles={assignable} employees={employees.data ?? []} />
        {(invites.data as InviteRow[] | null)?.length ? (
          <ul className="card divide-y divide-line text-sm">
            {(invites.data as InviteRow[]).map((i) => (
              <li key={i.id} className="flex min-h-14 flex-wrap items-center justify-between gap-3 px-4 py-2">
                <span>
                  {i.display_name ? `${i.display_name} · ` : ""}
                  {i.phone ? `+91 ${i.phone}` : i.email} · {isRole(i.role) ? ROLE_LABELS[i.role] : i.role} · waiting to sign in
                </span>
                {isRole(i.role) && assignable.includes(i.role) && (
                  <form action={cancelInvite}>
                    <input type="hidden" name="inviteId" value={i.id} />
                    <button className="btn-link-danger">Cancel</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">What each role can do</h2>
        <dl className="card grid gap-x-6 gap-y-3 p-5 text-sm sm:grid-cols-[10rem_1fr]">
          {ROLES.map((r) => (
            <div key={r} className="contents">
              <dt className="font-semibold">{ROLE_LABELS[r]}</dt>
              <dd className="text-muted">{ROLE_SUMMARIES[r]}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
