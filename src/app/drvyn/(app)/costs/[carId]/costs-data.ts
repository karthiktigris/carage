import { getCarPlan, getCosts, type GarageCar } from "@/lib/drvyn/data";
import { allSpend, averageEfficiency, mileage, summarise } from "@/lib/drvyn/costs";
import { todayInIndia } from "@/lib/format";

/** Everything the costs screens need for one car. */
export async function loadCosts(car: GarageCar) {
  const [{ fuel, expenses }, { history }] = await Promise.all([getCosts(car.id), getCarPlan(car)]);
  const today = todayInIndia();
  const year = today.slice(0, 4);
  const spend = allSpend(fuel, expenses, history);
  const readings = [
    ...fuel.filter((f) => f.odometer_km != null).map((f) => ({ on: f.filled_on, km: f.odometer_km! })),
    ...expenses.filter((e) => e.odometer_km != null).map((e) => ({ on: e.spent_on, km: e.odometer_km! })),
    ...history.filter((v) => v.own_visit && v.odometer_km).map((v) => ({ on: v.opened_at.slice(0, 10), km: v.odometer_km! })),
    ...(car.odometer_km != null && car.odometer_recorded_on ? [{ on: car.odometer_recorded_on, km: car.odometer_km }] : []),
  ];
  const yearAgo = new Date(Date.parse(`${today}T00:00:00Z`) - 365 * 86_400_000).toISOString().slice(0, 10);
  const thisYear = summarise(spend, readings, `${year}-01-01`, today);
  const lastYear12 = summarise(spend, readings, yearAgo, today);
  const points = mileage(fuel);
  return { fuel, expenses, history, spend, thisYear, lastYear12, points, avg: averageEfficiency(points.slice(-6)), year };
}
