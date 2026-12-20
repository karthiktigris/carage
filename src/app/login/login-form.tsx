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
        {state.notice && <p className="text-sm text-zinc-600 dark:text-zinc-400">{state.notice}</p>}
        <label className="flex flex-col gap-1 text-sm font-medium">
          Code
          <input
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            required
            className="rounded-md border border-zinc-300 px-3 py-2 text-lg tracking-widest dark:border-zinc-700 dark:bg-zinc-900"
          />
        </label>
        {state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
        <button
          name="intent"
          value="verify"
          disabled={pending}
          className="rounded-md bg-zinc-900 px-4 py-2 font-medium text-white disabled:opacity-60 dark:bg-white dark:text-zinc-900"
        >
          {pending ? "Checking…" : "Sign in"}
        </button>
        <button name="intent" value="resend" disabled={pending} className="text-sm text-zinc-600 underline dark:text-zinc-400">
          Send a new code
        </button>
        {state.kind === "email" && (
          <p className="text-xs text-zinc-500">You can also open the link in the email on this device.</p>
        )}
      </form>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm font-medium">
        Mobile number or email
        <input
          name="identifier"
          defaultValue={state.identifier}
          autoComplete="username"
          autoFocus
          required
          placeholder="98765 43210"
          className="rounded-md border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
        />
      </label>
      {state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
      <button
        name="intent"
        value="send"
        disabled={pending}
        className="rounded-md bg-zinc-900 px-4 py-2 font-medium text-white disabled:opacity-60 dark:bg-white dark:text-zinc-900"
      >
        {pending ? "Sending…" : "Send code"}
      </button>
    </form>
  );
}
