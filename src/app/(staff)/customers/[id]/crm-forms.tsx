"use client";

import { useActionState, useId } from "react";
import { recordConsent, saveCustomerNotes, setVehicleActive, type ActionState } from "../../follow-ups/actions";

const PURPOSE_LABELS = { reminders: "Service reminders", marketing: "Offers and promotions" } as const;

/** Yes / No buttons that log the customer's answer for one purpose. */
export function ConsentRow({
  customerId,
  purpose,
  current,
  since,
  canWrite,
}: {
  customerId: string;
  purpose: "reminders" | "marketing";
  current: boolean | null;
  since: string | null;
  canWrite: boolean;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(recordConsent, {});
  const id = useId();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="flex flex-col">
        <span className="font-medium">{PURPOSE_LABELS[purpose]}</span>
        <span className={`text-sm ${current === false ? "text-danger-ink" : current ? "text-success-ink" : "text-muted"}`}>
          {current == null ? "Not asked yet" : current ? "Said yes" : "Said no"}
          {since && <span className="text-muted"> · {since}</span>}
        </span>
        {state.error && <span role="alert" className="text-sm font-medium text-danger-ink">{state.error}</span>}
      </div>
      {canWrite && (
        <form action={action} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="customerId" value={customerId} />
          <input type="hidden" name="purpose" value={purpose} />
          <label className="sr-only" htmlFor={`${id}-ch`}>How they told you</label>
          <select id={`${id}-ch`} name="channel" className="field min-h-11 w-auto text-sm" defaultValue="counter">
            <option value="counter">At the counter</option>
            <option value="phone">On the phone</option>
            <option value="whatsapp_link">On WhatsApp</option>
            <option value="paper">On paper</option>
          </select>
          <button type="submit" name="granted" value="yes" className="btn-secondary btn-sm" disabled={pending || current === true}>Yes</button>
          <button type="submit" name="granted" value="no" className="btn-secondary btn-sm" disabled={pending || current === false}>No</button>
        </form>
      )}
    </div>
  );
}

export function NotesForm({ customerId, notes }: { customerId: string; notes: string | null }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(saveCustomerNotes, {});
  const id = useId();
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="customerId" value={customerId} />
      <label className="label" htmlFor={`${id}-notes`}>
        Notes for the front desk
        <textarea
          id={`${id}-notes`}
          name="notes"
          rows={3}
          maxLength={2000}
          defaultValue={notes ?? ""}
          placeholder="e.g. Prefers calls after 6 pm. Son Arun drops the car."
          className="field py-2.5"
        />
      </label>
      <div className="flex items-center gap-3">
        <button type="submit" className="btn-secondary btn-sm" disabled={pending}>{pending ? "Saving…" : "Save notes"}</button>
        {state.message && <span className="text-sm text-success-ink">{state.message}</span>}
        {state.error && <span role="alert" className="text-sm font-medium text-danger-ink">{state.error}</span>}
      </div>
    </form>
  );
}

const INACTIVE_LABELS: Record<string, string> = { sold: "Sold", scrapped: "Scrapped", moved: "Moved away", other: "Not coming back" };

/** Take a car off the reminder lists, or put it back. */
export function VehicleActiveForm({ customerId, vehicleId, reason }: { customerId: string; vehicleId: string; reason: string | null }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(setVehicleActive, {});
  const id = useId();
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="customerId" value={customerId} />
      <input type="hidden" name="vehicleId" value={vehicleId} />
      {reason ? (
        <>
          <span className="chip bg-canvas text-muted">Off reminders: {INACTIVE_LABELS[reason] ?? reason}</span>
          <button type="submit" name="reason" value="" className="btn-link" disabled={pending}>Put back on reminders</button>
        </>
      ) : (
        <>
          <label className="sr-only" htmlFor={`${id}-r`}>Stop reminders for this car</label>
          <select id={`${id}-r`} name="reason" className="field min-h-11 w-auto text-sm" defaultValue="" required>
            <option value="" disabled>Stop reminders…</option>
            <option value="sold">Car sold</option>
            <option value="scrapped">Scrapped</option>
            <option value="moved">Moved away</option>
            <option value="other">Other reason</option>
          </select>
          <button type="submit" className="btn-secondary btn-sm" disabled={pending}>Save</button>
        </>
      )}
      {state.error && <span role="alert" className="text-sm font-medium text-danger-ink">{state.error}</span>}
    </form>
  );
}
