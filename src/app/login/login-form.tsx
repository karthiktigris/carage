"use client";

import { useActionState } from "react";
import { signIn, type SignInState } from "./actions";

const initial: SignInState = { step: "identify" };

export function LoginForm() {
  const [state, action, pending] = useActionState(signIn, initial);

  if (state.step === "verify") {
    return (
      <form action={action} className="flex flex-col gap-4">
        <input type="hidden" name="identifier" value={state.identifier} />
        {state.notice && <p className="text-sm text-muted">{state.notice}</p>}
        <label className="label">
          Code
          <input
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            required
            className="field num text-xl tracking-[0.3em]"
          />
        </label>
        {state.error && <p role="alert" className="text-sm font-medium text-danger-ink">{state.error}</p>}
        <button
          name="intent"
          value="verify"
          disabled={pending}
          className="btn-primary"
        >
          {pending ? "Checking…" : "Sign in"}
        </button>
        <button name="intent" value="resend" disabled={pending} className="btn-link self-center">
          Send a new code
        </button>
        {state.kind === "email" && (
          <p className="text-center text-[13px] text-muted">You can also open the link in the email on this device.</p>
        )}
      </form>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="label">
        Mobile number or email
        <input
          name="identifier"
          defaultValue={state.identifier}
          autoComplete="username"
          autoFocus
          required
          placeholder="98765 43210"
          className="field"
        />
      </label>
      {state.error && <p role="alert" className="text-sm font-medium text-danger-ink">{state.error}</p>}
      <button
        name="intent"
        value="send"
        disabled={pending}
        className="btn-primary"
      >
        {pending ? "Sending…" : "Send code"}
      </button>
    </form>
  );
}
