"use client";

import { useActionState } from "react";
import { requestBooking, type BookingState } from "../actions";

export function BookingForm({
  carId, workshops, suggested, minDate, maxDate,
}: {
  carId: string;
  workshops: { id: string; name: string }[];
  suggested: { label: string; checked: boolean }[];
  minDate: string;
  maxDate: string;
}) {
  const [state, action, pending] = useActionState<BookingState, FormData>(requestBooking, {});
  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="carId" value={carId} />
      {workshops.length > 1 ? (
        <label className="label">
          Workshop
          <select name="workshopId" className="field">{workshops.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
        </label>
      ) : (
        <input type="hidden" name="workshopId" value={workshops[0]?.id} />
      )}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold text-ink-soft">What do you need?</legend>
        {suggested.map((s) => (
          <label key={s.label} className="flex min-h-12 items-center gap-3 rounded-[10px] border border-line-strong bg-surface px-3 has-checked:border-2 has-checked:border-primary">
            <input type="checkbox" name="jobs" value={s.label} defaultChecked={s.checked} className="size-5" />
            {s.label}
          </label>
        ))}
        <input name="otherJob" placeholder="Something else" aria-label="Something else" className="field" />
      </fieldset>
      <label className="label">
        Drop-off day
        <input type="date" name="dropOff" required min={minDate} max={maxDate} defaultValue={minDate} className="field" />
      </label>
      <label className="label">
        Anything else we should know?
        <textarea name="notes" rows={3} maxLength={1000} className="field py-3" placeholder="Slight noise from front left when braking" />
      </label>
      {state.error && <p role="alert" className="text-sm font-medium text-danger-ink">{state.error}</p>}
      <button disabled={pending} className="btn-primary">{pending ? "Sending…" : "Request booking"}</button>
      <p className="text-[13px] text-muted">The workshop confirms the day. When you arrive, these notes are already on their check-in screen.</p>
    </form>
  );
}
