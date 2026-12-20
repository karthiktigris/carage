import { formatDate, formatKm, formatRupees } from "@/lib/format";
import type { HistoryVisit } from "@/lib/drvyn/car";

/** Workshop visits, newest first, as a timeline. */
export function HistoryList({ visits }: { visits: HistoryVisit[] }) {
  if (!visits.length) return <p className="text-sm text-muted">No workshop visits on record yet.</p>;
  return (
    <ol className="flex flex-col">
      {visits.map((v, i) => {
        const work = [...v.labour, ...v.parts];
        return (
          <li key={v.job_id} className="flex gap-3">
            <div className="flex flex-col items-center" aria-hidden="true">
              <span className={`mt-1.5 size-3 rounded-full ${v.own_visit ? "bg-primary" : "bg-slate-400"}`} />
              {i < visits.length - 1 && <span className="w-0.5 flex-1 bg-line-strong" />}
            </div>
            <div className="card mb-3 flex min-w-0 flex-1 flex-col gap-1 p-3">
              <div className="flex justify-between gap-2 text-xs text-muted">
                <span>{formatDate(v.opened_at)}</span>
                {v.odometer_km != null && <span className="num">{formatKm(v.odometer_km)}</span>}
              </div>
              <p className="font-semibold">{visitTitle(v)}</p>
              {work.length > 0 && <p className="text-sm leading-snug text-muted">{summarise(work)}</p>}
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate">{v.workshop_name}</span>
                {v.own_visit && v.total_amount != null && v.total_amount > 0 ? (
                  <span className="num font-bold">{formatRupees(v.total_amount)}</span>
                ) : !v.own_visit ? (
                  <span className="text-xs text-muted">Before you owned it</span>
                ) : null}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function visitTitle(v: HistoryVisit): string {
  const first = v.labour[0] ?? v.parts[0];
  if (v.department && v.department !== "GENERAL" && !first) return titleCase(v.department);
  return first ? titleCase(first) : v.customer_remark || "Workshop visit";
}

function titleCase(s: string): string {
  const t = s.trim();
  return t === t.toUpperCase() && t.length > 4 ? t.charAt(0) + t.slice(1).toLowerCase() : t;
}

function summarise(items: string[]): string {
  const shown = items.slice(0, 6).map((s) => titleCase(s)).join(", ");
  return items.length > 6 ? `${shown} and ${items.length - 6} more` : shown;
}
