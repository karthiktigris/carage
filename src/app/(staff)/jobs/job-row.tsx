import Link from "next/link";
import { JobStatusChip } from "@/components/status-chip";
import { formatDateTime, formatPlate } from "@/lib/format";
import type { OpenJob } from "@/lib/jobs/board";

/** One job card in a list: plate, job number, car, customer, a note line and the status chip. */
export function JobRow({ job, note, urgent = false }: { job: OpenJob; note?: string; urgent?: boolean }) {
  const details = [job.jobNo, job.vehicleName, job.customerName].filter(Boolean).join(" · ");
  const promised = job.promisedAt ? `Promised ${formatDateTime(job.promisedAt)}` : null;
  const line = note ?? promised;
  return (
    <li>
      <Link href={`/jobs/${job.id}`} className="flex min-h-16 flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-canvas">
        <span className="flex min-w-0 flex-col">
          <span className="num font-semibold tracking-wide">{job.registrationNo ? formatPlate(job.registrationNo) : job.jobNo}</span>
          <span className="text-sm text-muted">{details}</span>
          {line && <span className={`text-sm font-medium ${urgent ? "text-danger-ink" : "text-ink-soft"}`}>{line}</span>}
        </span>
        <JobStatusChip status={job.status} />
      </Link>
    </li>
  );
}
