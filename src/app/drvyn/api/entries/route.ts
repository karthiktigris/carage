import { NextResponse, type NextRequest } from "next/server";
import { checkEntry } from "@/lib/drvyn/entry";
import { todayInIndia } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

// Saves fuel, charging and expense entries from the phone: one at a time when
// online, or a batch that was kept on the phone while offline. Sending the
// same entry twice stores it once (client_id).
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Sign in again." }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Unreadable entry." }, { status: 400 });
  }
  const list = (Array.isArray(body) ? body : [body]).slice(0, 200) as Record<string, unknown>[];
  // A day of slack: an entry saved offline late at night may arrive after midnight.
  const tomorrow = todayInIndia(new Date(Date.now() + 86_400_000));
  const results: { clientId: string; ok: boolean; errors?: Record<string, string> }[] = [];

  for (const raw of list) {
    const check = checkEntry(raw, tomorrow);
    const clientId = String(raw?.clientId ?? "");
    if (!check.ok) {
      results.push({ clientId, ok: false, errors: check.errors });
      continue;
    }
    const e = check.entry;
    const { error } =
      e.kind === "fuel"
        ? await supabase.from("owner_fuel_logs").upsert(
            { client_id: e.clientId, car_id: e.carId, user_id: auth.user.id, filled_on: e.on, odometer_km: e.odometerKm, quantity: e.quantity, unit: e.unit, amount: e.amount, full_tank: e.fullTank, charger: e.charger, note: e.note },
            { onConflict: "user_id,client_id", ignoreDuplicates: true },
          )
        : await supabase.from("owner_expenses").upsert(
            { client_id: e.clientId, car_id: e.carId, user_id: auth.user.id, spent_on: e.on, category: e.category, amount: e.amount, odometer_km: e.odometerKm, note: e.note },
            { onConflict: "user_id,client_id", ignoreDuplicates: true },
          );
    if (error) {
      results.push({ clientId, ok: false, errors: { form: error.code === "42501" ? "This car isn't in your garage." : error.message } });
      continue;
    }
    // A newer odometer reading moves the car's reading on.
    if (e.odometerKm != null) {
      const { data: car } = await supabase.from("owner_cars").select("odometer_km").eq("id", e.carId).maybeSingle();
      if (car && (car.odometer_km == null || e.odometerKm > car.odometer_km)) {
        await supabase.from("owner_cars").update({ odometer_km: e.odometerKm, odometer_recorded_on: e.on }).eq("id", e.carId);
      }
    }
    results.push({ clientId, ok: true });
  }
  return NextResponse.json({ results });
}
