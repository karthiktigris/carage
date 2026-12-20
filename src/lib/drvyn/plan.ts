// The model-specific service plan: for each schedule item, when it was last
// done (from workshop history) and when it's next due, by km and by date.
import { daysUntil, formatKm } from "../format";
import type { HistoryVisit } from "./car";
import { urgencyFor, type Urgency } from "./reminders";

export type ScheduleItem = {
  item_key: string;
  title: string;
  make_id: string | null;
  model_id: string | null;
  fuel_type: string | null;
  interval_km: number | null;
  interval_months: number | null;
  match_pattern: string;
  why: string;
  source: "typical" | "maker";
  sort: number;
};

export type Insight = { item_key: string; cars: number; median_first_km: number; model_label: string | null };

export type PlanItem = {
  key: string;
  title: string;
  why: string;
  source: "typical" | "maker";
  lastDoneOn: string | null;
  lastDoneKm: number | null;
  dueKm: number | null;
  dueOn: string | null;
  kmLeft: number | null;
  daysLeft: number | null;
  urgency: Urgency;
  insight: string | null;
};

export type CarForPlan = {
  make_id: string | null;
  model_id: string | null;
  fuel_type: string | null;
  manufacture_year: number | null;
};

/** Never-needed rows (e.g. spark plugs on an electric car) have this interval. */
const NOT_APPLICABLE_KM = 999_999;

/** The most specific schedule row per item for this car: model, then make, then any; own fuel before any fuel. */
export function scheduleFor(car: CarForPlan, rows: ScheduleItem[]): ScheduleItem[] {
  const score = (r: ScheduleItem) => {
    if (r.model_id && r.model_id !== car.model_id) return -1;
    if (r.make_id && r.make_id !== car.make_id) return -1;
    if (r.fuel_type && r.fuel_type !== car.fuel_type) return -1;
    return (r.model_id ? 4 : r.make_id ? 2 : 0) + (r.fuel_type ? 1 : 0);
  };
  const best = new Map<string, { row: ScheduleItem; s: number }>();
  for (const r of rows) {
    const s = score(r);
    if (s < 0) continue;
    const cur = best.get(r.item_key);
    if (!cur || s > cur.s) best.set(r.item_key, { row: r, s });
  }
  return [...best.values()]
    .map((b) => b.row)
    .filter((r) => r.interval_km !== NOT_APPLICABLE_KM)
    // Fuel-specific items (spark plugs, fuel filter) only when the fuel is known to need them.
    .filter((r) => r.fuel_type !== null || !["spark_plugs", "fuel_filter"].includes(r.item_key))
    .sort((a, b) => a.sort - b.sort);
}

function addMonths(date: string, months: number): string {
  const d = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

/** Latest visit whose work matches the item. */
export function lastDone(pattern: string, visits: HistoryVisit[]): HistoryVisit | null {
  let re: RegExp;
  try {
    // Postgres word boundaries \m and \M -> \b.
    re = new RegExp(pattern.replace(/\\[mM]/g, "\\b"), "i");
  } catch {
    return null;
  }
  const hits = visits.filter((v) => [...v.labour, ...v.parts].some((d) => re.test(d)));
  return hits.sort((a, b) => b.opened_at.localeCompare(a.opened_at))[0] ?? null;
}

function urgencyOf(kmLeft: number | null, daysLeft: number | null): Urgency {
  const byKm: Urgency | null = kmLeft == null ? null : kmLeft < 0 ? "overdue" : kmLeft <= 1000 ? "due" : kmLeft <= 3000 ? "soon" : "later";
  const byDate = daysLeft == null ? null : urgencyFor(daysLeft);
  const order: Urgency[] = ["overdue", "due", "soon", "later"];
  const all = [byKm, byDate].filter((u): u is Urgency => u != null);
  return all.length ? all.sort((a, b) => order.indexOf(a) - order.indexOf(b))[0] : "later";
}

export function buildPlan(
  car: CarForPlan,
  schedule: ScheduleItem[],
  visits: HistoryVisit[],
  odometerKm: number | null,
  insights: Insight[] = [],
  now = new Date(),
): PlanItem[] {
  const byKey = new Map(insights.map((i) => [i.item_key, i]));
  const bornOn = car.manufacture_year ? `${car.manufacture_year}-07-01` : null;

  return scheduleFor(car, schedule).map((s) => {
    const last = lastDone(s.match_pattern, visits);
    const lastKm = last?.odometer_km ?? null;
    const lastOn = last ? last.opened_at.slice(0, 10) : null;

    let dueKm: number | null = null;
    if (s.interval_km) dueKm = (lastKm ?? 0) + s.interval_km;
    let dueOn: string | null = null;
    if (s.interval_months) {
      const from = lastOn ?? bornOn;
      if (from) dueOn = addMonths(from, s.interval_months);
    }
    const kmLeft = dueKm != null && odometerKm != null ? dueKm - odometerKm : null;
    const daysLeft = dueOn ? daysUntil(dueOn, now) : null;

    const ins = byKey.get(s.item_key);
    const insight = ins
      ? `${ins.model_label ? `${ins.model_label}s` : "Cars like yours"} at Carage workshops first needed this at about ${formatKm(Math.round(ins.median_first_km / 1000) * 1000)} (${ins.cars} cars).`
      : null;

    return {
      key: s.item_key,
      title: s.title,
      why: s.why,
      source: s.source,
      lastDoneOn: lastOn,
      lastDoneKm: lastKm,
      dueKm,
      dueOn,
      kmLeft,
      daysLeft,
      urgency: urgencyOf(kmLeft, daysLeft),
      insight,
    };
  });
}
