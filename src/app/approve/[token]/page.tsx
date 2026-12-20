import type { Metadata } from "next";
import { Suspense } from "react";
import { Logo } from "@/components/icons";
import { formatMoney } from "@/lib/billing/gst";
import { formatDateTime, formatPhone, formatPlate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { ApprovalForm } from "./approval-form";

export const metadata: Metadata = { title: "Approve your estimate", robots: { index: false, follow: false } };

type Props = { params: Promise<{ token: string }> };

type CustomerEstimate = {
  id: string;
  version: number;
  status: string;
  sentAt: string | null;
  workshop: { name: string; phone: string | null; address: string | null; city: string | null };
  jobNo: string | null;
  registrationNo: string;
  vehicleName: string | null;
  customerName: string | null;
  lines: { id: string; type: string; description: string; qty: number; total: number; status: string; reason: string | null }[];
};

export default function ApprovePage(props: Props) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-8">
      <Suspense fallback={<p className="text-muted">Loading your estimate…</p>}>
        <Approve {...props} />
      </Suspense>
    </main>
  );
}

async function Approve({ params }: Props) {
  const { token } = await params;
  const valid = /^[0-9a-f-]{36}$/i.test(token);
  const supabase = await createClient();
  const { data } = valid ? await supabase.rpc("estimate_for_customer", { p_token: token }) : { data: null };
  const est = data as CustomerEstimate | null;
  if (!est) {
    return (
      <section className="card flex flex-col gap-2 p-6">
        <h1 className="text-2xl font-semibold">Link not found</h1>
        <p className="text-muted">This estimate link isn&apos;t valid any more. Please call the workshop.</p>
      </section>
    );
  }
  const total = est.lines.reduce((s, l) => s + Number(l.total), 0);
  const waiting = est.status === "sent";

  return (
    <>
      <header className="flex items-center gap-3">
        <span className="rounded-xl bg-navy p-1"><Logo size={40} /></span>
        <div className="flex flex-col">
          <span className="font-semibold">{est.workshop.name}</span>
          {est.workshop.phone && (
            <a href={`tel:+91${est.workshop.phone}`} className="num text-sm text-primary">{formatPhone(est.workshop.phone)}</a>
          )}
        </div>
      </header>

      <section className="flex flex-col gap-1">
        <p className="text-sm font-semibold uppercase tracking-wider text-primary">Estimate {est.version}{est.jobNo && ` · ${est.jobNo}`}</p>
        <h1 className="num text-[28px] leading-tight font-semibold">{formatPlate(est.registrationNo)}</h1>
        {est.vehicleName && <p className="text-ink-soft">{est.vehicleName}</p>}
        {est.sentAt && <p className="text-sm text-muted">Sent {formatDateTime(est.sentAt)} · total {formatMoney(total)}</p>}
      </section>

      {waiting ? (
        <>
          <p className="text-ink-soft">
            {est.customerName ? `Hello ${est.customerName}, please` : "Please"} approve or decline each item. We start only on what you approve.
          </p>
          <ApprovalForm token={token} customerName={est.customerName} lines={est.lines.filter((l) => l.status === "pending")} />
        </>
      ) : (
        <>
          <p role="status" className="card border-green-200 bg-green-50 p-4 font-semibold text-success-ink">
            Thank you, your answer has reached the workshop.
          </p>
          <ul className="card divide-y divide-line">
            {est.lines.map((l) => (
              <li key={l.id} className="flex items-start justify-between gap-3 p-4">
                <span className="flex flex-col">
                  <span className="font-medium">{l.description}</span>
                  <span className={`text-sm font-semibold ${l.status === "approved" ? "text-success-ink" : l.status === "rejected" ? "text-danger-ink" : "text-muted"}`}>
                    {l.status === "approved" ? "Approved" : l.status === "rejected" ? "Declined" : "Waiting"}
                  </span>
                </span>
                <span className="num shrink-0">{formatMoney(l.total)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
