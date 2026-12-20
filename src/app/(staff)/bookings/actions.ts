"use server";

import { revalidatePath } from "next/cache";
import { requireActiveOutlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

export async function decideBooking(fd: FormData) {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "jobs.write")) return;
  const supabase = await createClient();
  await supabase.rpc("staff_decide_booking", {
    p_booking: String(fd.get("id") ?? ""),
    p_status: fd.get("decision") === "decline" ? "declined" : "confirmed",
    p_note: String(fd.get("note") ?? ""),
  });
  revalidatePath("/bookings");
  revalidatePath("/dashboard");
}
