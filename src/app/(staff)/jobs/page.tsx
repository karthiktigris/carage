import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { io } from "next/cache";
import { AutoRefresh } from "@/components/auto-refresh";
import { StatusChip } from "@/components/status-chip";
import { requireActiveOutlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { getOpenJobs } from "@/lib/data/jobs";
import {
  attentionFor,
  describeAttention,
  inView,
  OPEN_STAGES,
  stageOf,
  summarize,
  VIEW_LABELS,
  VIEWS,
  type Stage,
  type View,
} from "@/lib/jobs/board";
import { JobRow } from "./job-row";

export const metadata: Metadata = { title: "Jobs · Carage" };

type Props = { searchParams: Promise<{ view?: string | string[]; stage?: string | string[] }> };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default function JobsPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Jobs searchParams={searchParams} />
    </Suspense>
  );
}

async function Jobs({ searchParams }: Props) {
  const { active } = await requireActiveOutlet();
  const params = await searchParams;
  const stageParam = first(params.stage);
  const viewParam = first(params.view);
  const stage = (OPEN_STAGES as string[]).includes(stageParam ?? "") ? (stageParam as Stage) : null;
  const view: View = !stage && (VIEWS as readonly string[]).includes(viewParam ?? "") ? (viewParam as View) : "open";

  await io();
  const now = new Date();
  const all = await getOpenJobs(active.workshopId);
  const summary = summarize(all, now);
  const jobs = all
    .filter((j) => (stage ? stageOf(j.status) === stage : inView(j, view, now)))
    .sort((a, b) => {
      const pa = a.promisedAt ? Date.parse(a.promisedAt) : Infinity;
      const pb = b.promisedAt ? Date.parse(b.promisedAt) : Infinity;
      return pa - pb || Date.parse(b.openedAt) - Date.parse(a.openedAt);
    });
  const mine = !can(active.role, "jobs.readAll");
  const title = mine ? "My jobs" : "Jobs";

  return (
    <div className="flex flex-col gap-6">
      <AutoRefresh seconds={60} />
      <div className="flex flex-col gap-1">
        <h1 className="text-[28px] leading-tight font-semibold">{title}</h1>
        <p className="text-muted">
          {mine ? "Open job cards assigned to you." : "Open job cards in this outlet, soonest promised first."} The drag-and-drop status board comes next.
        </p>
      </div>

      <nav aria-label="Filter jobs" className="flex flex-col gap-3">
        <ul className="flex flex-wrap gap-2">
          {VIEWS.map((v) => {
            const current = !stage && v === view;
            return (
              <li key={v}>
                <Link
                  href={v === "open" ? "/jobs" : `/jobs?view=${v}`}
                  aria-current={current ? "page" : undefined}
                  className={`chip min-h-11 px-4 text-sm ${current ? "bg-navy text-white" : "border border-line bg-surface text-ink-soft hover:border-line-strong"}`}
                >
                  {VIEW_LABELS[v]}
                  <span className="num">{summary[v]}</span>
                </Link>
              </li>
            );
          })}
        </ul>
        <ul className="flex flex-wrap items-center gap-2">
          <li className="text-sm text-muted">Stage:</li>
          {OPEN_STAGES.map((s) => (
            <li key={s}>
              <Link
                href={`/jobs?stage=${s}`}
                aria-current={stage === s ? "page" : undefined}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-1 ${stage === s ? "ring-2 ring-navy ring-offset-1" : ""}`}
              >
                <StatusChip status={s} />
                <span className="num text-sm text-muted">{summary.stages[s]}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {jobs.length ? (
        <ul className="card divide-y divide-line">
          {jobs.map((j) => {
            const a = attentionFor(j, now);
            return <JobRow key={j.id} job={j} note={a && a.reason !== "no_promise" ? describeAttention(a) : undefined} urgent={a?.reason === "late"} />;
          })}
        </ul>
      ) : (
        <p className="card p-4 text-ink-soft">No job cards here right now.</p>
      )}
    </div>
  );
}
