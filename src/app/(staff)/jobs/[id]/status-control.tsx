// Move a job card along: office staff pick any working status; technicians
// the four they are allowed (the database enforces the same).
import { can, type Role } from "@/lib/auth/roles";
import { setJobStatus } from "./actions";

const OPTIONS: { status: string; label: string; tech: boolean }[] = [
  { status: "in_progress", label: "In progress", tech: true },
  { status: "on_hold", label: "On hold", tech: true },
  { status: "awaiting_parts", label: "Waiting for parts", tech: true },
  { status: "ready", label: "Ready", tech: true },
  { status: "delivered", label: "Delivered", tech: false },
];

export function StatusControl({ jobId, status, role, due }: { jobId: string; status: string; role: Role; due: number }) {
  const office = can(role, "jobs.write");
  const tech = can(role, "jobs.updateAssignedStatus");
  if (!office && !tech) return null;
  if (["delivered", "invoiced", "closed", "cancelled", "returned"].includes(status) && !office) return null;
  const options = OPTIONS.filter((o) => (office ? true : o.tech) && o.status !== status);
  return (
    <section className="card flex flex-col gap-3 p-4" aria-labelledby="status-heading">
      <h2 id="status-heading" className="text-sm font-semibold tracking-wider text-muted uppercase">Move this job to</h2>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <form key={o.status} action={setJobStatus}>
            <input type="hidden" name="jobId" value={jobId} />
            <input type="hidden" name="status" value={o.status} />
            <button className={o.status === "ready" || o.status === "delivered" ? "btn-primary btn-sm" : "btn-secondary btn-sm"}>{o.label}</button>
          </form>
        ))}
      </div>
      {office && due > 0 && status === "ready" && (
        <p className="text-sm font-medium text-danger-ink">₹{due.toLocaleString("en-IN")} is still due. Collect it before handing over the keys.</p>
      )}
    </section>
  );
}
