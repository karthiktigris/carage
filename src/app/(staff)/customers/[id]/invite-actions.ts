"use server";

import { headers } from "next/headers";
import { requireActiveOutlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

export type InviteState = { url?: string; error?: string };

/** Creates a DRVYN invite link for this customer (shown once; only its hash is stored). */
export async function createDrvynInvite(_prev: InviteState, fd: FormData): Promise<InviteState> {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "customers.write")) return { error: "Your role can't invite customers." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_owner_invite", { p_customer: String(fd.get("customerId") ?? "") });
  if (error) return { error: error.message };
  const h = await headers();
  const origin = h.get("origin") ?? `https://${h.get("host")}`;
  return { url: `${origin}/drvyn/invite/${data as string}` };
}
