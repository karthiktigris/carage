import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { requireActiveOutlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { formatDateTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { ItemForm, StockForm, type ItemValues } from "../item-forms";

export const metadata: Metadata = { title: "Price list item · Carage" };

type Props = { searchParams: Promise<{ type?: string; id?: string }> };

const REASONS: Record<string, string> = {
  invoice: "Billed",
  invoice_cancelled: "Invoice cancelled",
  purchase: "Received",
  adjustment: "Correction",
};

export default function EditPage(props: Props) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Edit {...props} />
    </Suspense>
  );
}

const s = (v: unknown) => (v == null ? "" : String(v));

async function Edit({ searchParams }: Props) {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "billing.read")) notFound();
  const { type: typeParam, id } = await searchParams;
  const type = typeParam === "labour" ? "labour" : "part";
  const canEdit = can(active.role, "masters.write");
  if (!id && !canEdit) notFound();
  const supabase = await createClient();

  let values: ItemValues = {};
  let stock: number | null = null;
  let movements: { id: number; qty_change: number; reason: string; note: string | null; created_at: string }[] = [];
  if (id) {
    if (type === "part") {
      const { data } = await supabase.from("parts").select("*").eq("id", id).eq("workshop_id", active.workshopId).maybeSingle();
      if (!data) notFound();
      values = {
        id: data.id, name: data.name, code: s(data.item_code), oemPartNo: s(data.oem_part_no), salePrice: s(data.sale_price),
        purchasePrice: s(data.purchase_price), taxRate: data.tax_rate != null ? String(Number(data.tax_rate)) : "", hsn: s(data.hsn_code),
        brand: s(data.brand), unit: s(data.unit), lowStock: s(Number(data.low_stock_qty)), isActive: String(data.is_active),
      };
      stock = Number(data.stock_qty);
      const { data: m } = await supabase
        .from("part_stock_movements").select("id, qty_change, reason, note, created_at").eq("part_id", id).order("created_at", { ascending: false }).limit(20);
      movements = (m ?? []) as typeof movements;
    } else {
      const { data } = await supabase.from("labour_items").select("*").eq("id", id).eq("workshop_id", active.workshopId).maybeSingle();
      if (!data) notFound();
      values = {
        id: data.id, name: data.name, code: s(data.operation_code), rate: s(data.rate),
        taxRate: data.tax_rate != null ? String(Number(data.tax_rate)) : "", hsn: s(data.hsn_code), isActive: String(data.is_active),
      };
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <Link href={`/parts?type=${type}`} className="btn-link self-start px-0">
        <Icon name="arrowLeft" size={18} />
        Parts and labour
      </Link>
      <h1 className="text-[28px] leading-tight font-semibold">
        {id ? values.name : type === "part" ? "New part" : "New labour item"}
      </h1>
      <ItemForm type={type} values={values} readOnly={!canEdit} />

      {type === "part" && id && (
        <section className="card flex flex-col gap-4 p-5" aria-labelledby="stock-heading">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="stock-heading" className="text-lg font-semibold">Stock</h2>
            <span className={`num text-2xl font-semibold ${stock != null && stock <= 0 ? "text-danger-ink" : ""}`}>{stock}</span>
          </div>
          {can(active.role, "stock.write") && <StockForm partId={id} />}
          {movements.length > 0 && (
            <ul className="divide-y divide-line text-sm">
              {movements.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="flex flex-col">
                    <span className="font-medium">{REASONS[m.reason] ?? m.reason}{m.note && <span className="font-normal text-muted"> · {m.note}</span>}</span>
                    <span className="text-muted">{formatDateTime(m.created_at)}</span>
                  </span>
                  <span className={`num font-semibold ${Number(m.qty_change) < 0 ? "text-danger-ink" : "text-success-ink"}`}>
                    {Number(m.qty_change) > 0 ? "+" : ""}{Number(m.qty_change)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
