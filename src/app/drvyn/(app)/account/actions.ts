"use server";

import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/drvyn/data";
import { createClient } from "@/lib/supabase/server";

/** Turns reminders on or off, and records it as consent with each linked workshop. */
export async function setReminders(fd: FormData) {
  const user = await requireOwner();
  const on = fd.get("on") === "true";
  const supabase = await createClient();
  await supabase.from("owner_settings").upsert({ user_id: user.id, reminders_on: on, updated_at: new Date().toISOString() });
  await supabase.rpc("owner_set_consent", { p_purpose: "reminders", p_granted: on });
  revalidatePath("/drvyn/account");
}
