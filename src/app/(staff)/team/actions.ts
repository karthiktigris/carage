"use server";

import { revalidatePath } from "next/cache";
import { requireActiveOutlet } from "@/lib/auth/dal";
import { parseSignInIdentifier } from "@/lib/auth/identifier";
import { can, isRole, manageableRoles } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

export type TeamActionState = { error?: string; notice?: string };

async function managerContext() {
  const ctx = await requireActiveOutlet();
  if (!can(ctx.active.role, "team.manage")) throw new Error("Only owners and managers can manage the team.");
  return ctx;
}

export async function inviteMember(_prev: TeamActionState, formData: FormData): Promise<TeamActionState> {
  const { active } = await managerContext();
  const id = parseSignInIdentifier(String(formData.get("identifier") ?? ""));
  const role = formData.get("role");
  const displayName = String(formData.get("displayName") ?? "").trim() || null;
  const employeeId = String(formData.get("employeeId") ?? "") || null;
  if (!id) return { error: "Enter a 10-digit mobile number or an email address." };
  if (!isRole(role) || !manageableRoles(active.role).includes(role)) return { error: "You can't give that role." };

  const supabase = await createClient();
  const { error } = await supabase.from("workshop_invites").insert({
    workshop_id: active.workshopId,
    phone: id.kind === "phone" ? id.phone : null,
    email: id.kind === "email" ? id.email : null,
    role,
    display_name: displayName,
    employee_id: employeeId,
  });
  if (error) return { error: error.message };
  revalidatePath("/team");
  return { notice: `Invited. They get access the next time they sign in with ${id.kind === "phone" ? `+91 ${id.phone}` : id.email}.` };
}

export async function changeRole(formData: FormData) {
  const { active, user } = await managerContext();
  const userId = String(formData.get("userId") ?? "");
  const role = formData.get("role");
  if (userId === user.id) throw new Error("You can't change your own role.");
  if (!isRole(role) || !manageableRoles(active.role).includes(role)) throw new Error("You can't give that role.");
  const supabase = await createClient();
  const { error } = await supabase
    .from("workshop_members")
    .update({ role })
    .eq("workshop_id", active.workshopId)
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  revalidatePath("/team");
}

export async function removeMember(formData: FormData) {
  const { active } = await managerContext();
  const userId = String(formData.get("userId") ?? "");
  const supabase = await createClient();
  const { error } = await supabase
    .from("workshop_members")
    .delete()
    .eq("workshop_id", active.workshopId)
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  revalidatePath("/team");
}

export async function cancelInvite(formData: FormData) {
  const { active } = await managerContext();
  const supabase = await createClient();
  const { error } = await supabase
    .from("workshop_invites")
    .delete()
    .eq("workshop_id", active.workshopId)
    .eq("id", String(formData.get("inviteId") ?? ""));
  if (error) throw new Error(error.message);
  revalidatePath("/team");
}
