import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { requireActiveOutlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { formatMoney } from "@/lib/billing/gst";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Parts and labour · Carage" };

type Props = { searchParams: Promise<{ type?: string; q?: string; low?: string }> };

export default function PartsPage(props: Props) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Parts {...props} />
    </Suspense>
  );
}

async function Parts({ searchParams }: Props) {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "billing.read")) notFound();
  const params = await searchParams;
  const type = params.type === "labour" ? "labour" : "part";
  const q = (params.q ?? "").trim().replace(/[%_,()]/g, " ").trim();
  const low = type === "part" && params.low === "1";
  const supabase = await createClient();

  type Row = { id: string; name: string; code: string | null; hsn: string | null; price: number | null; tax: number | null; stock: number | null; lowAt: number | null; active: boolean };
  let rows: Row[] = [];
  if (type === "part") {
    let query = supabase
      .from("parts")
      .select("id, name, item_code, hsn_code, sale_price, tax_rate, stock_qty, low_stock_qty, is_active")
      .eq("workshop_id", active.workshopId)
      .order("name")
      .limit(100);
    if (q) query = query.or(`name.ilike.%${q}%,item_code.ilike.%${q}%,oem_part_no.ilike.%${q}%`);
    const { data } = await query;
    rows = (data ?? []).map((p) => ({
      id: p.id, name: p.name, code: p.item_code, hsn: p.hsn_code, price: p.sale_price, tax: p.tax_rate,
      stock: Number(p.stock_qty), lowAt: Number(p.low_stock_qty), active: p.is_active,
    }));
    if (low) rows = rows.filter((r) => r.stock != null && r.stock <= (r.lowAt ?? 0) && (r.lowAt ?? 0) > 0);
  } else {
    let query = supabase
      .from("labour_items")
      .select("id, name, operation_code, hsn_code, rate, tax_rate, is_active")
      .eq("workshop_id", active.workshopId)
      .order("name")
      .limit(100);
    if (q) query = query.ilike("name", `%${q}%`);
    const { data } = await query;
    rows = (data ?? []).map((l) => ({
      id: l.id, name: l.name, code: l.operation_code, hsn: l.hsn_code, price: l.rate, tax: l.tax_rate, stock: null, lowAt: null, active: l.is_active,
    }));
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-[28px] leading-tight font-semibold">Parts and labour</h1>
          <p className="text-muted">The price lists used on estimates and job cards, carried over from OKMechanic.</p>
        </div>
        {can(active.role, "masters.write") && (
          <Link href={`/parts/edit?type=${type}`} className="btn-primary btn-sm">
            <Icon name="plus" size={18} />
            {type === "part" ? "New part" : "New labour item"}
          </Link>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <ul className="flex flex-wrap gap-2">
          {(["part", "labour"] as const).map((t) => (
            <li key={t}>
              <Link
                href={`/parts?type=${t}`}
                aria-current={t === type ? "page" : undefined}
                className={`chip min-h-11 px-4 text-sm ${t === type ? "bg-navy text-white" : "border border-line bg-surface text-ink-soft"}`}
              >
                {t === "part" ? "Parts" : "Labour and services"}
              </Link>
            </li>
          ))}
          {type === "part" && (
            <li>
              <Link
                href={low ? "/parts?type=part" : "/parts?type=part&low=1"}
                aria-current={low ? "page" : undefined}
                className={`chip min-h-11 px-4 text-sm ${low ? "bg-amber-100 text-amber-800" : "border border-line bg-surface text-ink-soft"}`}
              >
                Low stock
              </Link>
            </li>
          )}
        </ul>
        <form className="flex gap-2" role="search">
          <input type="hidden" name="type" value={type} />
          <label htmlFor="parts-q" className="sr-only">Search</label>
          <input id="parts-q" name="q" defaultValue={q} placeholder={type === "part" ? "Name or part code" : "Service name"} className="field" />
          <button className="btn-secondary">
            <Icon name="search" size={20} />
            Search
          </button>
        </form>
      </div>

      {rows.length ? (
        <ul className="card divide-y divide-line">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/parts/edit?type=${type}&id=${r.id}`} className="flex min-h-16 flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-canvas">
                <span className="flex min-w-0 flex-col">
                  <span className={`font-medium ${r.active ? "" : "text-muted line-through"}`}>{r.name}</span>
                  <span className="num text-xs text-muted">{[r.code, r.hsn && `${type === "part" ? "HSN" : "SAC"} ${r.hsn}`, r.tax != null && `GST ${Number(r.tax)}%`].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="flex flex-col items-end">
                  <span className="num font-semibold">{r.price != null ? formatMoney(r.price) : "No price"}</span>
                  {r.stock != null && (
                    <span className={`num text-sm ${r.stock <= 0 ? "text-danger-ink" : r.lowAt && r.stock <= r.lowAt ? "text-amber-800" : "text-muted"}`}>
                      Stock {r.stock}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="card p-4 text-ink-soft">Nothing found.</p>
      )}
      {rows.length === 100 && <p className="text-sm text-muted">Showing the first 100. Search to narrow it down.</p>}
    </div>
  );
}
