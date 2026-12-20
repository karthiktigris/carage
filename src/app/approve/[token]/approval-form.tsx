"use client";

import { useActionState, useState } from "react";
import { formatMoney } from "@/lib/billing/gst";
import { decideByToken, type ApprovalState } from "./actions";

type Line = { id: string; description: string; type: string; qty: number; total: number };

export function ApprovalForm({ token, lines, customerName }: { token: string; lines: Line[]; customerName: string | null }) {
  const [state, action, pending] = useActionState<ApprovalState, FormData>(decideByToken, {});
  const [choice, setChoice] = useState<Record<string, "approved" | "rejected">>(
    Object.fromEntries(lines.map((l) => [l.id, "approved"])),
  );
  const approvedTotal = lines.filter((l) => choice[l.id] === "approved").reduce((s, l) => s + Number(l.total), 0);

  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="token" value={token} />
      <ul className="card divide-y divide-line">
        {lines.map((l) => (
          <li key={l.id} className="flex flex-col gap-3 p-4">
            <input type="hidden" name="lineId" value={l.id} />
            <div className="flex items-start justify-between gap-3">
              <span className="flex flex-col">
                <span className="font-medium">{l.description}</span>
                <span className="text-sm text-muted">{l.type === "part" ? `Part${Number(l.qty) !== 1 ? ` × ${Number(l.qty)}` : ""}` : "Labour"}</span>
              </span>
              <span className="num shrink-0 font-semibold">{formatMoney(l.total)}</span>
            </div>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={`Your answer for ${l.description}`}>
              {(["approved", "rejected"] as const).map((v) => (
                <label
                  key={v}
                  className={`btn btn-sm cursor-pointer border ${
                    choice[l.id] === v
                      ? v === "approved" ? "border-green-600 bg-green-50 text-success-ink" : "border-red-600 bg-red-50 text-danger-ink"
                      : "border-line-strong bg-surface text-ink-soft"
                  }`}
                >
                  <input type="radio" name={`decision_${l.id}`} value={v} checked={choice[l.id] === v} onChange={() => setChoice({ ...choice, [l.id]: v })} className="sr-only" />
                  {v === "approved" ? "Approve" : "Decline"}
                </label>
              ))}
            </div>
            {choice[l.id] === "rejected" && (
              <label className="label">
                Reason <span className="font-normal text-muted">(optional)</span>
                <input name={`reason_${l.id}`} className="field" placeholder="e.g. I'll do it next service" />
              </label>
            )}
          </li>
        ))}
      </ul>
      <p className="num flex items-baseline justify-between text-lg">
        <span className="font-sans">You approve</span>
        <strong>{formatMoney(approvedTotal)}</strong>
      </p>
      <label className="label">
        Your name
        <input name="name" defaultValue={customerName ?? ""} required className="field" autoComplete="name" />
      </label>
      {state.error && <p role="alert" className="font-medium text-danger-ink">{state.error}</p>}
      <button disabled={pending} className="btn-primary">{pending ? "Sending…" : "Send my answer"}</button>
      <p className="text-sm text-muted">Prices include GST. The workshop will only do the work you approve.</p>
    </form>
  );
}
