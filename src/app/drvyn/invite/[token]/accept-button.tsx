"use client";

import { useActionState } from "react";
import { acceptInvite } from "./actions";

export function AcceptInvite({ token }: { token: string }) {
  const [state, action, pending] = useActionState(acceptInvite, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="token" value={token} />
      {state.error && <p role="alert" className="text-sm font-medium text-danger-ink">{state.error}</p>}
      <button disabled={pending} className="btn-primary">{pending ? "Linking…" : "Add my cars to DRVYN"}</button>
    </form>
  );
}
