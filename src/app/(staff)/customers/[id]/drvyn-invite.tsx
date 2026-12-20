"use client";

import { useActionState, useState } from "react";
import { Icon } from "@/components/icons";
import { createDrvynInvite, type InviteState } from "./invite-actions";

/** Lets staff send a customer their DRVYN invite on WhatsApp (opens WhatsApp with the message ready). */
export function DrvynInvite({ customerId, phone, firstName, linked }: { customerId: string; phone: string | null; firstName: string; linked: boolean }) {
  const [state, action, pending] = useActionState<InviteState, FormData>(createDrvynInvite, {});
  const [copied, setCopied] = useState(false);

  const message = state.url
    ? `Hi ${firstName}, see your car's service history and get service reminders on DRVYN: ${state.url}`
    : "";

  return (
    <section className="card flex flex-col gap-3 p-5">
      <div>
        <h2 className="text-lg font-semibold">DRVYN app</h2>
        <p className="text-sm text-muted">
          {linked
            ? "This customer uses DRVYN and sees their service history there."
            : "Invite this customer to see their car's history and reminders in the DRVYN app."}
        </p>
      </div>
      {!state.url ? (
        <form action={action} className="flex flex-col gap-2">
          <input type="hidden" name="customerId" value={customerId} />
          {state.error && <p role="alert" className="text-sm font-medium text-danger-ink">{state.error}</p>}
          <button disabled={pending} className="btn-secondary btn-sm self-start">
            {pending ? "Creating link…" : linked ? "Send a new invite" : "Invite to DRVYN"}
          </button>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {phone && (
            <a href={`https://wa.me/91${phone}?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer" className="btn-primary btn-sm">
              <Icon name="share" size={18} />
              Send on WhatsApp
            </a>
          )}
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={async () => {
              await navigator.clipboard.writeText(message);
              setCopied(true);
            }}
          >
            {copied ? "Copied" : "Copy message"}
          </button>
          <p className="w-full text-[13px] text-muted">The link works once and expires in 30 days.</p>
        </div>
      )}
    </section>
  );
}
