"use client";

import { useActionState, useId, useState } from "react";
import { Icon } from "@/components/icons";
import { addFollowUp, type ActionState } from "./actions";

/** One-tap "Add to follow-ups" for a row in the due or lapsed lists. */
export function AddToQueueButton({
  customerId,
  vehicleId,
  kind,
  lastVisitOn,
  reason,
}: {
  customerId: string;
  vehicleId: string;
  kind: "lapsed" | "service_due" | "manual";
  lastVisitOn?: string | null;
  reason: string;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(addFollowUp, {});
  if (state.ok || state.message) {
    return (
      <span className="chip bg-green-50 text-success-ink">
        <Icon name="check" size={16} />
        {state.message ?? "Added"}
      </span>
    );
  }
  return (
    <form action={action} className="flex flex-col items-start gap-1">
      <input type="hidden" name="customerId" value={customerId} />
      <input type="hidden" name="vehicleId" value={vehicleId} />
      <input type="hidden" name="kind" value={kind === "service_due" ? "manual" : kind} />
      <input type="hidden" name="reason" value={reason} />
      {lastVisitOn && <input type="hidden" name="lastVisitOn" value={lastVisitOn} />}
      <button type="submit" className="btn-secondary btn-sm" disabled={pending}>
        <Icon name="plus" size={18} />
        {pending ? "Adding…" : "Add to follow-ups"}
      </button>
      {state.error && <p role="alert" className="text-sm font-medium text-danger-ink">{state.error}</p>}
    </form>
  );
}

type FormProps = { customerId: string; vehicles: { id: string; label: string }[]; today: string };

/** A follow-up on any date, with a short reason, from the customer page. */
export function NewFollowUpForm(props: FormProps) {
  // Each opening gets a fresh form (and fresh action state).
  const [opened, setOpened] = useState(0);
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState(false);
  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn-secondary btn-sm" onClick={() => { setOpen(true); setAdded(false); setOpened((n) => n + 1); }}>
          <Icon name="plus" size={18} />
          Add follow-up
        </button>
        {added && <span className="text-sm text-success-ink">Added to follow-ups.</span>}
      </div>
    );
  }
  return <FollowUpForm key={opened} {...props} onClose={(ok) => { setOpen(false); setAdded(ok); }} />;
}

function FollowUpForm({ customerId, vehicles, today, onClose }: FormProps & { onClose: (added: boolean) => void }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(async (prev: ActionState, fd: FormData) => {
    const next = await addFollowUp(prev, fd);
    if (next.ok) onClose(true);
    return next;
  }, {});
  const id = useId();
  return (
    <form action={action} className="card flex flex-col gap-3 p-4">
      <input type="hidden" name="customerId" value={customerId} />
      <input type="hidden" name="kind" value="manual" />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="label" htmlFor={`${id}-reason`}>
          What for
          <input id={`${id}-reason`} name="reason" className="field" required maxLength={200} placeholder="e.g. Call back with tyre quote" />
        </label>
        <label className="label" htmlFor={`${id}-due`}>
          When
          <input id={`${id}-due`} name="dueOn" type="date" className="field" min={today} defaultValue={today} required />
        </label>
        {vehicles.length > 0 && (
          <label className="label" htmlFor={`${id}-vehicle`}>
            Car
            <select id={`${id}-vehicle`} name="vehicleId" className="field" defaultValue={vehicles.length === 1 ? vehicles[0].id : ""}>
              <option value="">Not about one car</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>{v.label}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {state.error && <p role="alert" className="text-sm font-medium text-danger-ink">{state.error}</p>}
      <div className="flex gap-2">
        <button type="submit" className="btn-primary btn-sm" disabled={pending}>{pending ? "Adding…" : "Add"}</button>
        <button type="button" className="btn-link" onClick={() => onClose(false)}>Cancel</button>
      </div>
    </form>
  );
}
