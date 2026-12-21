"use client";

import { useActionState } from "react";
import { ownerSignIn, type OwnerSignInState } from "./actions";

const initial: OwnerSignInState = { step: "identify" };

export function OwnerSignInForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState(ownerSignIn, initial);

  if (state.step === "verify") {
    return (
      <form action={action} className="flex flex-col gap-4">
        <input type="hidden" name="identifier" value={state.identifier} />
        <input type="hidden" name="next" value={next ?? ""} />
        {state.notice && <p className="text-sm text-muted">{state.notice}</p>}
        <label className="label">
          Code
          <input name="code" inputMode="numeric" autoComplete="one-time-code" autoFocus required className="field num text-xl tracking-[0.3em]" />
        </label>
        {state.error && <p role="alert" className="text-sm font-medium text-danger-ink">{state.error}</p>}
        <button name="intent" value="verify" disabled={pending} className="btn-primary">
          {pending ? "Checking…" : "Sign in"}
        </button>
        <button name="intent" value="resend" disabled={pending} className="btn-link self-center">
          Send a new code
        </button>
      </form>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <label className="label">
        Mobile number or email
        <input name="identifier" defaultValue={state.identifier} autoComplete="username" autoFocus required placeholder="98765 43210" className="field" />
        <span className="text-[13px] font-normal text-muted">Use the number your workshop has on file, and we&apos;ll find your cars.</span>
      </label>
      {state.error && <p role="alert" className="text-sm font-medium text-danger-ink">{state.error}</p>}
      <button name="intent" value="send" disabled={pending} className="btn-primary">
        {pending ? "Sending…" : "Send code"}
      </button>
    </form>
  );
}
