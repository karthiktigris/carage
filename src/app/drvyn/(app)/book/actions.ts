"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwner } from "@/lib/drvyn/data";
import { createClient } from "@/lib/supabase/server";

export type BookingState = { error?: string };

export async function requestBooking(_prev: BookingState, fd: FormData): Promise<BookingState> {
  await requireOwner();
  const jobs = fd.getAll("jobs").map(String).filter(Boolean);
  const extra = String(fd.get("otherJob") ?? "").trim();
  if (extra) jobs.push(extra);
  const supabase = await createClient();
  const { error } = await supabase.rpc("owner_request_booking", {
    p_car: String(fd.get("carId") ?? ""),
    p_workshop: String(fd.get("workshopId") ?? ""),
    p_jobs: jobs,
    p_drop_off: String(fd.get("dropOff") ?? ""),
    p_notes: String(fd.get("notes") ?? ""),
  });
  if (error) return { error: error.message };
  revalidatePath("/drvyn/book");
  redirect("/drvyn/book?sent=1");
}

export async function cancelBooking(fd: FormData) {
  await requireOwner();
  const supabase = await createClient();
  await supabase.rpc("owner_cancel_booking", { p_booking: String(fd.get("id") ?? "") });
  revalidatePath("/drvyn/book");
}
