// Job status chips: every status has a colour, an icon and a word, so it
// never relies on colour alone. Shared by the status board, job cards and lists.

import { STAGES, STATUS_TO_STAGE, type Stage } from "@/lib/jobs/board";

export const JOB_STATUSES = STAGES;
export type JobStatus = Stage;

const STYLES: Record<JobStatus, { label: string; className: string; path: string }> = {
  checked_in: { label: "Checked in", className: "bg-line text-ink-soft", path: "M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" },
  awaiting_approval: { label: "Awaiting approval", className: "bg-amber-100 text-amber-800", path: "M12 6v6l4 2M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z" },
  in_progress: { label: "In progress", className: "bg-primary-soft text-primary", path: "M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z" },
  waiting_parts: { label: "Waiting for parts", className: "bg-purple-100 text-purple-800", path: "M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8" },
  quality_check: { label: "Quality check", className: "bg-teal-100 text-teal-800", path: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3" },
  ready: { label: "Ready", className: "bg-green-100 text-success-ink", path: "M20 6L9 17l-5-5" },
  delivered: { label: "Delivered", className: "bg-slate-100 text-muted", path: "M5 12h14M13 6l6 6-6 6" },
};

export function StatusChip({ status }: { status: JobStatus }) {
  const s = STYLES[status];
  return (
    <span className={`chip ${s.className}`}>
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
        <path d={s.path} />
      </svg>
      {s.label}
    </span>
  );
}

const OTHER_LABELS: Record<string, string> = { cancelled: "Cancelled", returned: "Returned" };

/** Chip for a job card's status as stored in the database. */
export function JobStatusChip({ status }: { status: string }) {
  const chip = STATUS_TO_STAGE[status];
  if (chip) return <StatusChip status={chip} />;
  return <span className="chip bg-slate-100 text-muted">{OTHER_LABELS[status] ?? status}</span>;
}
