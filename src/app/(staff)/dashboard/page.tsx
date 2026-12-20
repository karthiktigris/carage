import type { Metadata } from "next";
import { Suspense } from "react";
import { Icon, type IconName } from "@/components/icons";
import { JOB_STATUSES, StatusChip } from "@/components/status-chip";
import Link from "next/link";
import { JobStatusChip } from "@/components/status-chip";
import { getStaffContext } from "@/lib/auth/dal";
import { can, ROLE_LABELS, ROLE_SUMMARIES } from "@/lib/auth/roles";
import { formatDateTime, formatPlate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { LookupBox } from "../vehicles/lookup-box";

export const metadata: Metadata = { title: "Dashboard · Carage" };

const comingNext: { icon: IconName; title: string; body: string }[] = [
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

      {can(active.role, "customers.read") && (
        <section className="flex flex-col gap-3" aria-labelledby="lookup-heading">
          <h2 id="lookup-heading" className="text-xl font-semibold">Check in a car</h2>
          <LookupBox />
        </section>
      )}

      {can(active.role, "jobs.readAll") && (
        <Suspense fallback={null}>
          <RecentCheckIns workshopId={active.workshopId} />
        </Suspense>
      )}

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

async function RecentCheckIns({ workshopId }: { workshopId: string }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("job_cards")
    .select("id, job_no, status, opened_at, vehicles(registration_no), customers(name)")
    .eq("workshop_id", workshopId)
    .eq("source", "carage")
    .order("opened_at", { ascending: false })
    .limit(8);
  const jobs = (data ?? []) as unknown as {
    id: string; job_no: string | null; status: string; opened_at: string;
    vehicles: { registration_no: string } | null; customers: { name: string } | null;
  }[];
  if (!jobs.length) return null;
  return (
    <section className="flex flex-col gap-3" aria-labelledby="recent-heading">
      <h2 id="recent-heading" className="text-xl font-semibold">Recent check-ins</h2>
      <ul className="card divide-y divide-line">
        {jobs.map((j) => (
          <li key={j.id}>
            <Link href={`/jobs/${j.id}`} className="flex min-h-16 flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-canvas">
              <span className="flex flex-col">
                <span className="num font-semibold tracking-wide">{j.vehicles ? formatPlate(j.vehicles.registration_no) : j.job_no}</span>
                <span className="text-sm text-muted">
                  <span className="num">{j.job_no}</span>
                  {j.customers && ` · ${j.customers.name}`} · {formatDateTime(j.opened_at)}
                </span>
              </span>
              <JobStatusChip status={j.status} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
