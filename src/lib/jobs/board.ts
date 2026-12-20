// What the home page and the job list show: which jobs are open, which stage
// each is in, and which need someone's attention. Pure functions over the open
// job cards of one outlet (5 to 30 at a time), so they are easy to test.
import { todayInIndia } from "../format";

/** The stages staff see, in workshop order. Same keys as the status chips. */
export const STAGES = [
  "checked_in",
  "awaiting_approval",
  "in_progress",
  "waiting_parts",
  "quality_check",
  "ready",
  "delivered",
] as const;
export type Stage = (typeof STAGES)[number];

/** Database job_status -> the stage shown to staff. Cancelled and returned have no stage. */
export const STATUS_TO_STAGE: Record<string, Stage> = {
  draft: "checked_in",
  estimate_sent: "awaiting_approval",
  in_progress: "in_progress",
  reopened: "in_progress",
  on_hold: "in_progress",
  outsourced: "in_progress",
  awaiting_parts: "waiting_parts",
  ready: "ready",
  delivered: "delivered",
  invoiced: "delivered",
  closed: "delivered",
};

/** Statuses of a car that has left, or will never come back, to the workshop floor. */
export const CLOSED_STATUSES = ["delivered", "invoiced", "closed", "cancelled", "returned"] as const;

/** Stages that a car still in the workshop can be in (the stage strip). */
export const OPEN_STAGES: Stage[] = ["checked_in", "awaiting_approval", "in_progress", "waiting_parts", "ready"];

export type OpenJob = {
  id: string;
  jobNo: string | null;
  status: string;
  openedAt: string;
  promisedAt: string | null;
  /** When the job entered its current status; falls back to openedAt. */
  statusSince: string;
  registrationNo: string | null;
  vehicleName: string | null;
  customerName: string | null;
};

const HOUR = 3_600_000;
export const THRESHOLDS = {
  /** An estimate with no reply for this long needs a call. */
  awaitingReplyMs: 4 * HOUR,
  /** A ready car not collected for this long. */
  readyUncollectedMs: 24 * HOUR,
  /** On hold or waiting for parts for this long. */
  stuckMs: 48 * HOUR,
};

export function isOpen(status: string): boolean {
  return !(CLOSED_STATUSES as readonly string[]).includes(status);
}

export function stageOf(status: string): Stage | null {
  return STATUS_TO_STAGE[status] ?? null;
}

/** Start and end of today in India, as epoch milliseconds. */
export function todayRange(now: Date): { start: number; end: number } {
  const start = Date.parse(`${todayInIndia(now)}T00:00:00+05:30`);
  return { start, end: start + 24 * HOUR };
}

/** Promised time has passed and the car isn't ready yet. */
export function isLate(job: OpenJob, now: Date): boolean {
  return job.promisedAt != null && stageOf(job.status) !== "ready" && Date.parse(job.promisedAt) < now.getTime();
}

/** Promised for later today and not ready yet (late ones count as late, not here). */
export function isDueToday(job: OpenJob, now: Date): boolean {
  if (job.promisedAt == null || stageOf(job.status) === "ready") return false;
  const t = Date.parse(job.promisedAt);
  return t >= now.getTime() && t < todayRange(now).end;
}

export const VIEWS = ["open", "due_today", "late", "waiting_customer", "ready"] as const;
export type View = (typeof VIEWS)[number];

export const VIEW_LABELS: Record<View, string> = {
  open: "In the workshop",
  due_today: "Due out today",
  late: "Late",
  waiting_customer: "Waiting on customer",
  ready: "Ready for pickup",
};

export function inView(job: OpenJob, view: View, now: Date): boolean {
  switch (view) {
    case "open":
      return isOpen(job.status);
    case "due_today":
      return isDueToday(job, now);
    case "late":
      return isLate(job, now);
    case "waiting_customer":
      return stageOf(job.status) === "awaiting_approval";
    case "ready":
      return stageOf(job.status) === "ready";
  }
}

export type Summary = Record<View, number> & { stages: Record<Stage, number> };

export function summarize(jobs: OpenJob[], now: Date): Summary {
  const open = jobs.filter((j) => isOpen(j.status));
  const stages = Object.fromEntries(STAGES.map((s) => [s, 0])) as Record<Stage, number>;
  for (const j of open) {
    const s = stageOf(j.status);
    if (s) stages[s] += 1;
  }
  const count = (v: View) => open.filter((j) => inView(j, v, now)).length;
  return {
    open: open.length,
    due_today: count("due_today"),
    late: count("late"),
    waiting_customer: count("waiting_customer"),
    ready: count("ready"),
    stages,
  };
}

export type AttentionReason = "late" | "ready_uncollected" | "awaiting_reply" | "stuck" | "no_promise";

export type AttentionItem = { job: OpenJob; reason: AttentionReason; /** How long, in ms: late by, ready for, waiting for. */ forMs: number };

const REASON_ORDER: AttentionReason[] = ["late", "ready_uncollected", "awaiting_reply", "stuck", "no_promise"];

/** The one most pressing reason a job needs attention, or null. */
export function attentionFor(job: OpenJob, now: Date): AttentionItem | null {
  if (!isOpen(job.status)) return null;
  const t = now.getTime();
  const inStatus = t - Date.parse(job.statusSince);
  if (isLate(job, now)) return { job, reason: "late", forMs: t - Date.parse(job.promisedAt!) };
  if (job.status === "ready" && inStatus >= THRESHOLDS.readyUncollectedMs) return { job, reason: "ready_uncollected", forMs: inStatus };
  if (job.status === "estimate_sent" && inStatus >= THRESHOLDS.awaitingReplyMs) return { job, reason: "awaiting_reply", forMs: inStatus };
  if ((job.status === "on_hold" || job.status === "awaiting_parts") && inStatus >= THRESHOLDS.stuckMs) {
    return { job, reason: "stuck", forMs: inStatus };
  }
  if (job.promisedAt == null && job.status !== "ready") return { job, reason: "no_promise", forMs: t - Date.parse(job.openedAt) };
  return null;
}

/** Jobs that need someone, most urgent first: by reason, then the longest-waiting. */
export function needsAttention(jobs: OpenJob[], now: Date): AttentionItem[] {
  return jobs
    .map((j) => attentionFor(j, now))
    .filter((a): a is AttentionItem => a != null)
    .sort((a, b) => REASON_ORDER.indexOf(a.reason) - REASON_ORDER.indexOf(b.reason) || b.forMs - a.forMs);
}

/** "25 min", "3 h", "2 days". */
export function formatSpan(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? "1 day" : `${d} days`;
}

export function describeAttention(a: AttentionItem): string {
  const span = formatSpan(a.forMs);
  switch (a.reason) {
    case "late":
      return `${span} past promised time`;
    case "ready_uncollected":
      return `Ready for ${span}, not collected`;
    case "awaiting_reply":
      return `Estimate sent ${span} ago, no reply`;
    case "stuck":
      return a.job.status === "awaiting_parts" ? `Waiting for parts for ${span}` : `On hold for ${span}`;
    case "no_promise":
      return "No promised time set";
  }
}
