"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function acceptInvite(_prev: { error?: string }, fd: FormData): Promise<{ error?: string }> {
  const token = String(fd.get("token") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.rpc("accept_owner_invite", { p_token: token });
  if (error) return { error: error.message };
  await supabase.rpc("link_owner_accounts");
  redirect("/drvyn/garage");
}
