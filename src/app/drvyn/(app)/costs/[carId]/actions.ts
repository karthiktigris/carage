"use server";

import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/drvyn/data";
import { createClient } from "@/lib/supabase/server";

export async function deleteEntry(fd: FormData) {
  await requireOwner();
  const table = fd.get("kind") === "fuel" ? "owner_fuel_logs" : "owner_expenses";
  const supabase = await createClient();
  await supabase.from(table).delete().eq("id", String(fd.get("id") ?? ""));
  revalidatePath(`/drvyn/costs/${String(fd.get("carId") ?? "")}`);
}
