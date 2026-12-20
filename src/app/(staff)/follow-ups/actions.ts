"use server";

import { revalidatePath } from "next/cache";
import { requireActiveOutlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { isChannel, isOutcome, isTaskKind } from "@/lib/crm/messages";
import { todayInIndia } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export type ActionState = { ok?: boolean; error?: string; message?: string };

function text(fd: FormData, key: string) {
  return String(fd.get(key) ?? "").trim();
}

function isUuid(v: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}

function isDate(v: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(v);
}

async function frontDesk() {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "customers.write")) return null;
  return active;
}

function refreshPages(customerId?: string) {
  revalidatePath("/follow-ups", "layout");
  if (customerId) revalidatePath(`/customers/${customerId}`);
}

/** Log a call or message on a follow-up and move it on. */
export async function logContact(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const active = await frontDesk();
  if (!active) return { error: "Only the front desk can update follow-ups." };
  const taskId = text(fd, "taskId");
  const channel = text(fd, "channel") || "call";
  const outcome = text(fd, "outcome");
  const ratingRaw = text(fd, "rating");
  const nextOn = text(fd, "nextOn");
  const note = text(fd, "note").slice(0, 1000);
  if (!isUuid(taskId) || !isChannel(channel)) return { error: "Something went wrong. Reload and try again." };
  if (outcome && !isOutcome(outcome)) return { error: "Pick what happened." };
  if (!outcome && !nextOn && !note) return { error: "Pick what happened, or a day to try again." };
  if (nextOn && (!isDate(nextOn) || nextOn < todayInIndia())) return { error: "Pick a day from today onwards." };
  const rating = ratingRaw ? Number(ratingRaw) : null;
  if (rating != null && !(Number.isInteger(rating) && rating >= 1 && rating <= 5)) return { error: "Rating is 1 to 5." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("crm_log_contact", {
    p_task_id: taskId,
    p_channel: channel,
    p_outcome: outcome || null,
    p_note: note || null,
    p_rating: rating,
    p_next_on: nextOn || null,
  });
  if (error) return { error: error.code === "23514" || error.code === "P0002" ? error.message : `Could not save: ${error.message}` };
  refreshPages(text(fd, "customerId") || undefined);
  return { ok: true };
}

/** Put a customer on the queue by hand: a win-back call or any follow-up. */
export async function addFollowUp(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const active = await frontDesk();
  if (!active) return { error: "Only the front desk can add follow-ups." };
  const customerId = text(fd, "customerId");
  const vehicleId = text(fd, "vehicleId");
  const kind = text(fd, "kind") || "manual";
  const dueOn = text(fd, "dueOn") || todayInIndia();
  const reason = text(fd, "reason").slice(0, 200);
  if (!isUuid(customerId) || (vehicleId && !isUuid(vehicleId)) || !isTaskKind(kind)) return { error: "Something went wrong. Reload and try again." };
  if (!isDate(dueOn) || dueOn < todayInIndia()) return { error: "Pick a day from today onwards." };
  if (kind === "manual" && !reason) return { error: "Say what the follow-up is for." };

  // A win-back call is one per last visit; anything else is its own task.
  const lastVisit = text(fd, "lastVisitOn");
  const cycleKey = kind === "lapsed" && isDate(lastVisit) ? `lapsed:${vehicleId}:${lastVisit}` : crypto.randomUUID();

  const supabase = await createClient();
  const { error } = await supabase.from("crm_tasks").insert({
    workshop_id: active.workshopId,
    customer_id: customerId,
    vehicle_id: vehicleId || null,
    kind,
    cycle_key: cycleKey,
    due_on: dueOn,
    reason: reason || null,
  });
  if (error) {
    if (error.code === "23505") return { message: "Already on the follow-up list." };
    return { error: `Could not add it: ${error.message}` };
  }
  refreshPages(customerId);
  return { ok: true, message: "Added to follow-ups." };
}

/** Record the customer's yes or no to reminders or offers. */
export async function recordConsent(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const active = await frontDesk();
  if (!active) return { error: "Only the front desk can record consent." };
  const customerId = text(fd, "customerId");
  const purpose = text(fd, "purpose");
  const granted = text(fd, "granted");
  const channel = text(fd, "channel") || "counter";
  if (!isUuid(customerId) || !["reminders", "marketing"].includes(purpose) || !["yes", "no"].includes(granted)) {
    return { error: "Something went wrong. Reload and try again." };
  }
  if (!["counter", "phone", "whatsapp_link", "paper"].includes(channel)) return { error: "Pick how they told you." };
  const supabase = await createClient();
  const { data: user } = await supabase.auth.getUser();
  const { error } = await supabase.from("customer_consents").insert({
    workshop_id: active.workshopId,
    customer_id: customerId,
    purpose,
    granted: granted === "yes",
    channel,
    recorded_by: user.user?.id ?? null,
  });
  if (error) return { error: `Could not save: ${error.message}` };
  refreshPages(customerId);
  return { ok: true };
}

/** Free-text notes on the customer (preferences, who to call, etc.). */
export async function saveCustomerNotes(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const active = await frontDesk();
  if (!active) return { error: "Only the front desk can edit notes." };
  const customerId = text(fd, "customerId");
  if (!isUuid(customerId)) return { error: "Something went wrong. Reload and try again." };
  const notes = text(fd, "notes").slice(0, 2000);
  const supabase = await createClient();
  const { error } = await supabase
    .from("customers")
    .update({ notes: notes || null })
    .eq("id", customerId)
    .eq("workshop_id", active.workshopId);
  if (error) return { error: `Could not save: ${error.message}` };
  refreshPages(customerId);
  return { ok: true, message: "Saved." };
}

/** Take a car off the reminder lists (sold, scrapped, moved), or put it back. */
export async function setVehicleActive(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const active = await frontDesk();
  if (!active) return { error: "Only the front desk can change this." };
  const vehicleId = text(fd, "vehicleId");
  const reason = text(fd, "reason");
  if (!isUuid(vehicleId) || (reason && !["sold", "scrapped", "moved", "other"].includes(reason))) {
    return { error: "Something went wrong. Reload and try again." };
  }
  const supabase = await createClient();
  const { error } = await supabase
    .from("vehicles")
    .update({ crm_inactive_reason: reason || null })
    .eq("id", vehicleId)
    .eq("workshop_id", active.workshopId);
  if (error) return { error: `Could not save: ${error.message}` };
  refreshPages(text(fd, "customerId") || undefined);
  return { ok: true };
}
