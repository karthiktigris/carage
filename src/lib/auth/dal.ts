// Data access layer for the signed-in staff member. Server-only: every page
// and action reads the user, their outlets and their role through here.
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isRole, type Role } from "./roles";

export const ACTIVE_OUTLET_COOKIE = "carage_outlet";

export type Outlet = {
  workshopId: string;
  slug: string;
  name: string;
  organizationName: string | null;
  role: Role;
};

export type StaffContext = {
  user: { id: string; email: string | null; phone: string | null };
  outlets: Outlet[];
  active: Outlet | null;
};

/** The signed-in user, or a redirect to the sign-in page. */
export const requireUser = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect("/login");
  return data.user;
});

export const getOutlets = cache(async (): Promise<Outlet[]> => {
  await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_workshops");
  if (error) throw new Error(`Could not load your outlets: ${error.message}`);
  return (data ?? [])
    .filter((row: { role: unknown }) => isRole(row.role))
    .map((row: { workshop_id: string; slug: string; name: string; organization_name: string | null; role: Role }) => ({
      workshopId: row.workshop_id,
      slug: row.slug,
      name: row.name,
      organizationName: row.organization_name,
      role: row.role,
    }));
});

/** User, outlets, and the outlet they're working in (cookie, else the first). */
export const getStaffContext = cache(async (): Promise<StaffContext> => {
  const user = await requireUser();
  const outlets = await getOutlets();
  const chosen = (await cookies()).get(ACTIVE_OUTLET_COOKIE)?.value;
  const active = outlets.find((o) => o.workshopId === chosen) ?? outlets[0] ?? null;
  return {
    user: { id: user.id, email: user.email ?? null, phone: user.phone ?? null },
    outlets,
    active,
  };
});

/** The active outlet; sends people without any outlet to the dashboard, which explains why. */
export async function requireActiveOutlet(): Promise<StaffContext & { active: Outlet }> {
  const ctx = await getStaffContext();
  if (!ctx.active) redirect("/dashboard");
  return ctx as StaffContext & { active: Outlet };
}
