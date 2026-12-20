import type { Metadata } from "next";
import { Suspense } from "react";
import { Icon, type IconName } from "@/components/icons";
import { JOB_STATUSES, StatusChip } from "@/components/status-chip";
import { getStaffContext } from "@/lib/auth/dal";
import { ROLE_LABELS, ROLE_SUMMARIES } from "@/lib/auth/roles";

export const metadata: Metadata = { title: "Dashboard · Carage" };

const comingNext: { icon: IconName; title: string; body: string }[] = [
  { icon: "search", title: "Lookup and check-in", body: "Find a customer by plate, VIN or mobile and open a job card in under a minute." },
  { icon: "jobs", title: "Status board", body: "Every job in the workshop by stage, with promised times and who is on it." },
  { icon: "estimate", title: "Estimates", body: "Parts and labour lines the customer approves or declines one by one." },
  { icon: "billing", title: "Billing", body: "Turn approved work into a GST bill and record UPI, cash or card payments." },
];

export default function DashboardPage() {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  const { user, active } = await getStaffContext();

  if (!active) {
    return (
      <section className="card flex flex-col gap-3 p-6">
        <h1 className="text-2xl font-semibold">No outlet access yet</h1>
        <p className="text-muted">
          You&apos;re signed in as {user.phone ? `+${user.phone}` : user.email}, but no outlet has added you.
          Ask your manager to invite this {user.phone ? "mobile number" : "email"} from the Team page, then sign in again.
        </p>
      </section>
    );
  }

  return (
    <>
      <section className="flex flex-col gap-1">
        {active.organizationName && <p className="text-sm font-semibold uppercase tracking-wider text-primary">{active.organizationName}</p>}
        <h1 className="text-[28px] leading-tight font-semibold">{active.name}</h1>
      </section>

      <section className="card flex items-start gap-4 p-5">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-[10px] bg-primary-soft text-primary">
          <Icon name="user" size={22} />
        </span>
        <div className="flex flex-col gap-1">
          <p className="font-semibold">You&apos;re signed in as {ROLE_LABELS[active.role]}</p>
          <p className="text-muted">{ROLE_SUMMARIES[active.role]}</p>
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-semibold">Coming next</h2>
          <p className="text-muted">These screens are being built in this order.</p>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {comingNext.map((m) => (
            <li key={m.title} className="card flex gap-4 p-5">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-[10px] bg-canvas text-ink-soft">
                <Icon name={m.icon} size={22} />
              </span>
              <div className="flex flex-col gap-1">
                <p className="font-semibold">{m.title}</p>
                <p className="text-sm leading-relaxed text-muted">{m.body}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">Job stages</h2>
        <ul className="flex flex-wrap gap-2">
          {JOB_STATUSES.map((s) => (
            <li key={s}>
              <StatusChip status={s} />
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
