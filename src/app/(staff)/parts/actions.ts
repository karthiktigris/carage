"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireActiveOutlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { parseAmount } from "@/lib/billing/gst";
import { createClient } from "@/lib/supabase/server";

export type ItemState = { errors?: Record<string, string>; error?: string; saved?: number };

function text(fd: FormData, key: string) {
  return String(fd.get(key) ?? "").trim();
}

function money(fd: FormData, key: string, errors: Record<string, string>, label: string) {
  const raw = text(fd, key);
  if (!raw) return null;
  const v = parseAmount(raw);
  if (v == null || v < 0) errors[key] = `Enter ${label} in rupees.`;
  return v;
}

export async function saveItem(_prev: ItemState, fd: FormData): Promise<ItemState> {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "masters.write")) return { error: "Only the owner and managers can change the price list." };
  const type = text(fd, "type") === "labour" ? "labour" : "part";
  const id = text(fd, "id");
  const errors: Record<string, string> = {};
  const name = text(fd, "name");
  if (!name) errors.name = "Enter the name.";
  const taxRaw = text(fd, "taxRate");
  const taxRate = taxRaw ? parseAmount(taxRaw) : null;
  if (taxRaw && (taxRate == null || taxRate < 0 || taxRate > 40)) errors.taxRate = "Choose the GST rate.";
  const hsn = text(fd, "hsn") || null;
  if (hsn && !/^\d{4,8}$/.test(hsn)) errors.hsn = "HSN or SAC codes are 4 to 8 digits.";

  const row: Record<string, unknown> = { name, tax_rate: taxRate, hsn_code: hsn, is_active: fd.get("isActive") !== "off" };
  if (type === "part") {
    row.item_code = text(fd, "code") || null;
    row.oem_part_no = text(fd, "oemPartNo") || null;
    row.brand = text(fd, "brand") || null;
    row.unit = text(fd, "unit") || "UNT";
    row.sale_price = money(fd, "salePrice", errors, "the selling price");
    row.purchase_price = money(fd, "purchasePrice", errors, "the purchase price");
    const low = text(fd, "lowStock");
    row.low_stock_qty = low ? parseAmount(low) ?? 0 : 0;
  } else {
    row.operation_code = text(fd, "code") || null;
    row.rate = money(fd, "rate", errors, "the rate");
  }
  if (Object.keys(errors).length) return { errors };

  const supabase = await createClient();
  const table = type === "part" ? "parts" : "labour_items";
  if (id) {
    const { error } = await supabase.from(table).update(row).eq("id", id).eq("workshop_id", active.workshopId);
    if (error) return { error: error.message };
    revalidatePath("/parts");
    return { saved: Date.now() };
  }
  const { data, error } = await supabase.from(table).insert({ ...row, workshop_id: active.workshopId }).select("id").single();
  if (error) return { error: error.message };
  revalidatePath("/parts");
  redirect(`/parts/edit?type=${type}&id=${data.id}`);
}

export async function moveStock(_prev: ItemState, fd: FormData): Promise<ItemState> {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "stock.write")) return { error: "Only the owner, managers and accounts can change stock." };
  const partId = text(fd, "partId");
  const reason = text(fd, "reason") === "adjustment" ? "adjustment" : "purchase";
  const qty = parseAmount(text(fd, "qty"));
  const errors: Record<string, string> = {};
  if (qty == null || qty === 0) errors.qty = reason === "purchase" ? "Enter how many came in." : "Enter the change, like 2 or -1.";
  else if (reason === "purchase" && qty < 0) errors.qty = "Received stock can't be negative. Use a correction.";
  const note = text(fd, "note");
  if (reason === "adjustment" && !note) errors.note = "Say why the stock is corrected.";
  if (Object.keys(errors).length) return { errors };
  const supabase = await createClient();
  const { error } = await supabase.from("part_stock_movements").insert({
    workshop_id: active.workshopId, part_id: partId, qty_change: qty, reason, note: note || null,
  });
  if (error) return { error: error.message.includes("does not exist") ? "Apply the billing database update in Supabase first." : error.message };
  revalidatePath("/parts");
  revalidatePath(`/parts/edit`);
  return { saved: Date.now() };
}
