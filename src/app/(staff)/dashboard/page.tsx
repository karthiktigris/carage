import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { io } from "next/cache";
import { AutoRefresh } from "@/components/auto-refresh";
import { Icon } from "@/components/icons";
import { StatusChip } from "@/components/status-chip";
import { getStaffContext, type Outlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { getOpenJobs, getTodayCounts } from "@/lib/data/jobs";
import { getMoneySummary, getNotInvoicedCount } from "@/lib/data/billing";
import { formatMoney } from "@/lib/billing/gst";
import { compareToLastMonth, DUE_BUCKET_LABELS, PAYMENT_METHOD_LABELS, type DueBucket } from "@/lib/billing/money";
import { todayInIndia } from "@/lib/format";
import {
  describeAttention,
  needsAttention,
  OPEN_STAGES,
  summarize,
  VIEW_LABELS,
  type Summary,
  type View,
} from "@/lib/jobs/board";
import { createClient } from "@/lib/supabase/server";
import { LookupBox } from "../vehicles/lookup-box";
import { JobRow } from "../jobs/job-row";

export const metadata: Metadata = { title: "Home · Carage" };

const ATTENTION_LIMIT = 8;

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

  await io();
  const now = new Date();
  const today = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" }).format(now);

  return (
    <>
      <AutoRefresh seconds={60} />
      <section className="flex flex-col gap-1">
        {active.organizationName && <p className="text-sm font-semibold uppercase tracking-wider text-primary">{active.organizationName}</p>}
        <h1 className="text-[28px] leading-tight font-semibold">{active.name}</h1>
        <p className="text-muted">{today}</p>
      </section>

      {can(active.role, "customers.read") && (
        <section className="flex flex-col gap-3" aria-labelledby="lookup-heading">
          <h2 id="lookup-heading" className="text-xl font-semibold">Check in a car</h2>
          <LookupBox />
        </section>
      )}

      {can(active.role, "jobs.readAll") ? (
        <Suspense fallback={<p className="text-muted">Loading today&apos;s jobs…</p>}>
          <Workshop outlet={active} now={now} />
        </Suspense>
      ) : (
        <Suspense fallback={<p className="text-muted">Loading your jobs…</p>}>
          <MyJobs outlet={active} now={now} />
        </Suspense>
      )}
    </>
  );
}

/** Office roles: today's tiles, the stage strip, what needs attention, recent check-ins. */
async function Workshop({ outlet, now }: { outlet: Outlet; now: Date }) {
  const [jobs, todayCounts] = await Promise.all([getOpenJobs(outlet.workshopId), getTodayCounts(outlet.workshopId, now)]);
  const summary = summarize(jobs, now);
  const attention = needsAttention(jobs, now);
  const money = can(outlet.role, "billing.read") && (
    <Suspense fallback={<p className="text-muted">Loading money…</p>}>
      <MoneyToday outlet={outlet} now={now} />
    </Suspense>
  );
  const accountsFirst = outlet.role === "accounts";

  return (
    <>
      {accountsFirst && money}
      <section className="flex flex-col gap-3" aria-labelledby="today-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="today-heading" className="text-xl font-semibold">Today</h2>
          <p className="text-sm text-muted">
            <span className="num">{todayCounts.checkedIn}</span> checked in · <span className="num">{todayCounts.delivered}</span> delivered so far
          </p>
        </div>
        <Tiles summary={summary} />
      </section>

      {!accountsFirst && money}

      <StageStrip summary={summary} />

      <section className="flex flex-col gap-3" aria-labelledby="attention-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="attention-heading" className="text-xl font-semibold">Needs attention</h2>
          {attention.length > ATTENTION_LIMIT && (
            <span className="text-sm text-muted">
              Showing {ATTENTION_LIMIT} of <span className="num">{attention.length}</span>
            </span>
          )}
        </div>
        {attention.length ? (
          <ul className="card divide-y divide-line">
            {attention.slice(0, ATTENTION_LIMIT).map((a) => (
              <JobRow key={a.job.id} job={a.job} note={describeAttention(a)} urgent={a.reason === "late"} />
            ))}
          </ul>
        ) : (
          <p className="card flex items-center gap-3 p-4 text-ink-soft">
            <Icon name="check" size={20} className="text-success-ink" />
            Nothing needs attention right now.
          </p>
        )}
      </section>

      <Suspense fallback={null}>
        <RecentCheckIns workshopId={outlet.workshopId} />
      </Suspense>
    </>
  );
}

const TILES: { view: View; icon: "car" | "clock" | "alert" | "estimate" | "check"; tone: (n: number) => string }[] = [
  { view: "open", icon: "car", tone: () => "text-ink" },
  { view: "due_today", icon: "clock", tone: () => "text-ink" },
  { view: "late", icon: "alert", tone: (n) => (n > 0 ? "text-danger-ink" : "text-ink") },
  { view: "waiting_customer", icon: "estimate", tone: (n) => (n > 0 ? "text-amber-800" : "text-ink") },
  { view: "ready", icon: "check", tone: (n) => (n > 0 ? "text-success-ink" : "text-ink") },
];

function Tiles({ summary }: { summary: Summary }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {TILES.map((t) => {
        const n = summary[t.view];
        const alarm = t.view === "late" && n > 0;
        return (
          <li key={t.view}>
            <Link
              href={`/jobs?view=${t.view}`}
              className={`card flex h-full min-h-28 flex-col justify-between gap-2 p-4 transition-colors duration-150 hover:border-line-strong ${alarm ? "border-red-200 bg-red-50" : ""}`}
            >
              <span className={`flex items-center gap-2 text-sm font-medium ${alarm ? "text-danger-ink" : "text-muted"}`}>
                <Icon name={t.icon} size={18} />
                {VIEW_LABELS[t.view]}
              </span>
              <span className={`num text-4xl font-semibold ${t.tone(n)}`}>{n}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function StageStrip({ summary }: { summary: Summary }) {
  return (
    <section className="flex flex-col gap-3" aria-labelledby="stages-heading">
      <h2 id="stages-heading" className="text-xl font-semibold">By stage</h2>
      <ol className="card grid grid-cols-2 divide-line sm:grid-cols-3 lg:grid-cols-5 lg:divide-x">
        {OPEN_STAGES.map((s) => (
          <li key={s}>
            <Link href={`/jobs?stage=${s}`} className="flex h-full flex-col items-start gap-2 p-4 hover:bg-canvas">
              <StatusChip status={s} />
              <span className="num text-2xl font-semibold">{summary.stages[s]}</span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Technicians: the open job cards assigned to them, soonest promised first. */
async function MyJobs({ outlet, now }: { outlet: Outlet; now: Date }) {
  const jobs = (await getOpenJobs(outlet.workshopId)).slice().sort((a, b) => {
    const pa = a.promisedAt ? Date.parse(a.promisedAt) : Infinity;
    const pb = b.promisedAt ? Date.parse(b.promisedAt) : Infinity;
    return pa - pb;
  });
  const late = new Set(needsAttention(jobs, now).filter((a) => a.reason === "late").map((a) => a.job.id));

  return (
    <section className="flex flex-col gap-3" aria-labelledby="my-jobs-heading">
      <h2 id="my-jobs-heading" className="text-xl font-semibold">My jobs</h2>
      {jobs.length ? (
        <ul className="card divide-y divide-line">
          {jobs.map((j) => (
            <JobRow key={j.id} job={j} urgent={late.has(j.id)} />
          ))}
        </ul>
      ) : (
        <p className="card p-4 text-ink-soft">No job cards are assigned to you right now.</p>
      )}
    </section>
  );
}

async function RecentCheckIns({ workshopId }: { workshopId: string }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("job_cards")
    .select("id, job_no, status, opened_at, promised_at, vehicles(registration_no), customers(name)")
    .eq("workshop_id", workshopId)
    .eq("source", "carage")
    .order("opened_at", { ascending: false })
    .limit(5);
  const jobs = (data ?? []) as unknown as {
    id: string; job_no: string | null; status: string; opened_at: string; promised_at: string | null;
    vehicles: { registration_no: string } | null; customers: { name: string } | null;
  }[];
  if (!jobs.length) return null;
  return (
    <section className="flex flex-col gap-3" aria-labelledby="recent-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="recent-heading" className="text-xl font-semibold">Recent check-ins</h2>
        <Link href="/jobs" className="btn-link text-sm">
          All open jobs
          <Icon name="arrowRight" size={16} />
        </Link>
      </div>
      <ul className="card divide-y divide-line">
        {jobs.map((j) => (
          <JobRow
            key={j.id}
            job={{
              id: j.id,
              jobNo: j.job_no,
              status: j.status,
              openedAt: j.opened_at,
              promisedAt: j.promised_at,
              statusSince: j.opened_at,
              registrationNo: j.vehicles?.registration_no ?? null,
              vehicleName: null,
              customerName: j.customers?.name ?? null,
            }}
            note={`Checked in ${new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(j.opened_at))}`}
          />
        ))}
      </ul>
    </section>
  );
}

/** Money today. Advisors see only today's collections; owners, managers, accounts and viewers see it all. */
async function MoneyToday({ outlet, now }: { outlet: Outlet; now: Date }) {
  const today = todayInIndia(now);
  const [m, notInvoiced] = await Promise.all([getMoneySummary(outlet.workshopId, today), getNotInvoicedCount(outlet.workshopId)]);
  if (!m) return null;
  const full = outlet.role !== "advisor";
  const versus = compareToLastMonth(m.monthToDate);
  const methods = m.collectedToday.byMethod.map((b) => `${PAYMENT_METHOD_LABELS[b.method] ?? b.method} ${formatMoney(b.amount)}`).join(" · ");

  return (
    <section className="flex flex-col gap-3" aria-labelledby="money-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="money-heading" className="text-xl font-semibold">Money today</h2>
        <Link href="/billing" className="btn-link text-sm">
          Billing
          <Icon name="arrowRight" size={16} />
        </Link>
      </div>
      <ul className={`grid gap-3 ${full ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-2"}`}>
        {full && (
          <MoneyTile label="Billed today" href="/billing?view=today" value={m.billedToday.amount}
            note={`${m.billedToday.count} invoice${m.billedToday.count === 1 ? "" : "s"}`} />
        )}
        <MoneyTile label="Collected today" href="/billing?view=today" value={m.collectedToday.amount} note={methods || "Nothing yet"} />
        {full && (
          <MoneyTile
            label="Still due"
            href="/billing"
            value={m.dues.amount}
            tone={m.dues.buckets.over_30 > 0 ? "danger" : undefined}
            note={
              m.dues.count
                ? (Object.keys(DUE_BUCKET_LABELS) as DueBucket[])
                    .filter((b) => m.dues.buckets[b] > 0)
                    .map((b) => `${DUE_BUCKET_LABELS[b]} ${formatMoney(m.dues.buckets[b])}`)
                    .join(" · ")
                : "All invoices paid"
            }
          />
        )}
        {full && (
          <MoneyTile label="Billed this month" href="/billing?view=all" value={m.monthToDate.amount} note={versus ?? "Nothing billed last month to compare"} />
        )}
        {!full && notInvoiced > 0 && (
          <li>
            <Link href="/billing" className="card flex h-full min-h-28 flex-col justify-between gap-2 p-4 hover:border-line-strong">
              <span className="text-sm font-medium text-muted">Ready but not invoiced</span>
              <span className="num text-3xl font-semibold">{notInvoiced}</span>
            </Link>
          </li>
        )}
      </ul>
      {full && notInvoiced > 0 && (
        <Link href="/billing" className="card flex items-center justify-between gap-3 border-amber-200 bg-amber-50 p-4 font-medium text-amber-900 hover:border-amber-300">
          <span><span className="num">{notInvoiced}</span> car{notInvoiced === 1 ? " is" : "s are"} ready or delivered without an invoice</span>
          <Icon name="arrowRight" size={18} />
        </Link>
      )}
    </section>
  );
}

function MoneyTile({ label, value, note, href, tone }: { label: string; value: number; note: string; href: string; tone?: "danger" }) {
  return (
    <li>
      <Link href={href} className="card flex h-full min-h-28 flex-col justify-between gap-2 p-4 transition-colors duration-150 hover:border-line-strong">
        <span className="text-sm font-medium text-muted">{label}</span>
        <span className={`num text-3xl font-semibold ${tone === "danger" ? "text-danger-ink" : "text-ink"}`}>{formatMoney(value).replace(/\.00$/, "")}</span>
        <span className="text-sm text-ink-soft">{note}</span>
      </Link>
    </li>
  );
}
