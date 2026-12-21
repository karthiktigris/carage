"use client";

import Link from "next/link";
import { useActionState, useId, useState } from "react";
import { Icon } from "@/components/icons";
import { CHANNEL_LABELS, dueLabel, OUTCOME_LABELS, TASK_KIND_LABELS, type Outcome } from "@/lib/crm/messages";
import { formatPlate } from "@/lib/format";
import type { QueueTask } from "@/lib/data/crm";
import { logContact, type ActionState } from "./actions";
import { ContactLinks } from "./contact-links";

const DONE_OUTCOMES: Outcome[] = ["reached", "booked", "not_interested", "opted_out", "wrong_number", "sold"];

export function TaskCard({
  task,
  outletName,
  daysUntilDue,
  today,
  tomorrow,
  canWrite,
}: {
  task: QueueTask;
  outletName: string;
  /** Days until due (negative when overdue). */
  daysUntilDue: number;
  today: string;
  tomorrow: string;
  canWrite: boolean;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(logContact, {});
  const [channel, setChannel] = useState<"call" | "whatsapp" | "email">("call");
  const [outcome, setOutcome] = useState<Outcome | "later" | "">("");
  const [rating, setRating] = useState<number | null>(null);
  const id = useId();
  const car = [task.registrationNo ? formatPlate(task.registrationNo) : null, task.vehicleName].filter(Boolean).join(" · ");

  if (state.ok) return null;

  return (
    <li className="card flex flex-col gap-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="chip bg-primary-soft text-primary">{TASK_KIND_LABELS[task.kind]}</span>
            {daysUntilDue < 0 && <span className="chip bg-red-50 text-danger-ink">{dueLabel(daysUntilDue)}</span>}
            {task.attempts > 0 && (
              <span className="text-sm text-muted">
                Tried <span className="num">{task.attempts}</span> {task.attempts === 1 ? "time" : "times"}
              </span>
            )}
          </div>
          <Link href={`/customers/${task.customerId}`} className="text-lg font-semibold hover:underline">
            {task.customerName}
          </Link>
          {car && <p className="num text-sm text-ink-soft">{car}</p>}
          {task.reason && <p className="text-sm font-medium text-ink-soft">{task.reason}</p>}
          {task.note && <p className="text-sm text-muted">Last note: {task.note}</p>}
        </div>
      </div>

      <ContactLinks
        onContact={setChannel}
        target={{
          kind: task.kind,
          customerName: task.customerName,
          phone: task.phone,
          email: task.email,
          whatsappOptIn: task.whatsappOptIn,
          remindersConsent: task.remindersConsent,
          registrationNo: task.registrationNo,
          vehicleName: task.vehicleName,
          date: task.aboutDate,
          outletName,
          today,
        }}
      />

      {canWrite && (
        <form action={action} className="flex flex-col gap-3 border-t border-line pt-4">
          <input type="hidden" name="taskId" value={task.id} />
          <input type="hidden" name="customerId" value={task.customerId} />
          <input type="hidden" name="channel" value={channel} />
          <input type="hidden" name="outcome" value={outcome === "later" ? "" : outcome} />
          {rating != null && <input type="hidden" name="rating" value={rating} />}

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-semibold text-ink-soft">
              What happened? <span className="font-normal text-muted">({CHANNEL_LABELS[channel]})</span>
            </legend>
            <div className="flex flex-wrap gap-2">
              {(["no_answer", "later", ...DONE_OUTCOMES] as const).map((o) => (
                <button
                  key={o}
                  type="button"
                  aria-pressed={outcome === o}
                  onClick={() => setOutcome(outcome === o ? "" : o)}
                  className={`chip min-h-11 px-4 text-sm ${outcome === o ? "bg-navy text-white" : "border border-line bg-surface text-ink-soft hover:border-line-strong"}`}
                >
                  {o === "later" ? "Call later" : OUTCOME_LABELS[o]}
                </button>
              ))}
            </div>
          </fieldset>

          {task.kind === "post_service" && outcome === "reached" && (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-semibold text-ink-soft">How happy were they? (optional)</legend>
              <div className="flex gap-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={rating === n}
                    aria-label={`${n} out of 5`}
                    onClick={() => setRating(rating === n ? null : n)}
                    className={`num flex size-11 items-center justify-center rounded-[10px] border text-base font-semibold ${rating === n ? "border-navy bg-navy text-white" : "border-line-strong bg-surface text-ink"}`}
                  >
                    {n}
                  </button>
                ))}
              </div>
              {rating != null && rating <= 2 && <p className="text-sm font-medium text-danger-ink">Unhappy customer: add a note so the manager can call back.</p>}
            </fieldset>
          )}

          {outcome !== "" && (<>
          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <label className="label" htmlFor={`${id}-note`}>
              Note
              <input id={`${id}-note`} name="note" className="field" placeholder="e.g. Will come on Saturday morning" maxLength={1000} />
            </label>
            {!DONE_OUTCOMES.includes(outcome as Outcome) && (
              <label className="label" htmlFor={`${id}-next`}>
                Try again on
                <input id={`${id}-next`} name="nextOn" type="date" className="field" min={today} defaultValue={tomorrow} required={outcome === "later"} />
              </label>
            )}
          </div>

          {state.error && <p role="alert" className="text-sm font-medium text-danger-ink">{state.error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn-primary btn-sm" disabled={pending}>
              <Icon name="check" size={18} />
              {pending ? "Saving…" : DONE_OUTCOMES.includes(outcome as Outcome) ? "Save and close" : "Save"}
            </button>
          </div>
          </>)}
        </form>
      )}
    </li>
  );
}
