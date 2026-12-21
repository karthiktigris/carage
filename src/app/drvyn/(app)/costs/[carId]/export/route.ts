import { NextResponse, type NextRequest } from "next/server";
import { getCar, getCosts, getHistory } from "@/lib/drvyn/data";
import { toCsv } from "@/lib/drvyn/costs";
import { todayInIndia } from "@/lib/format";

// Service history, fuel and expenses for one car as a CSV download.
export async function GET(_request: NextRequest, ctx: RouteContext<"/drvyn/costs/[carId]/export">) {
  const { carId } = await ctx.params;
  const car = await getCar(carId);
  if (!car) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const [{ fuel, expenses }, history] = await Promise.all([getCosts(car.id), car.identity_id ? getHistory(car.id) : Promise.resolve([])]);
  const csv = toCsv(car.registration_no, fuel, expenses, history);
  return new NextResponse(`\uFEFF${csv}`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="DRVYN-${car.registration_no}-${todayInIndia()}.csv"`,
      "cache-control": "no-store",
    },
  });
}
