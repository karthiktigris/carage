"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type ApprovalState = { error?: string; done?: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The customer's answer from the approval link. No sign-in: the unguessable token is the key. */
export async function decideByToken(_prev: ApprovalState, fd: FormData): Promise<ApprovalState> {
  const token = String(fd.get("token") ?? "");
  if (!UUID.test(token)) return { error: "This link isn't valid." };
  const name = String(fd.get("name") ?? "").trim().slice(0, 80);
  if (!name) return { error: "Please enter your name." };
  const decisions = fd
    .getAll("lineId")
    .map(String)
    .filter((id) => UUID.test(id))
    .map((id) => ({
      line: id,
      decision: fd.get(`decision_${id}`) === "approved" ? "approved" : "rejected",
      reason: String(fd.get(`reason_${id}`) ?? "").trim().slice(0, 200) || null,
    }));
  if (!decisions.length) return { error: "Nothing to answer." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_estimate_by_token", { p_token: token, p_decisions: decisions, p_name: name });
  if (error) return { error: error.message.includes("no longer waiting") ? "This estimate has already been answered." : "Something went wrong. Please call the workshop." };
  revalidatePath(`/approve/${token}`);
  return { done: true };
}
