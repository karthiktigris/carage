import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { Icon } from "@/components/icons";
import { requireActiveOutlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { TASK_KIND_LABELS, TASK_KINDS } from "@/lib/crm/messages";
import { countUpcoming, getQueue, refreshQueue } from "@/lib/data/crm";
import { daysUntil, todayInIndia } from "@/lib/format";
import { FollowUpTabs } from "./tabs";
import { TaskCard } from "./task-card";

export const metadata: Metadata = { title: "Follow-ups · Carage" };

const SHOWN = 40;

function addDays(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export default function FollowUpsPage() {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <FollowUps />
    </Suspense>
  );
}

async function FollowUps() {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "customers.read")) redirect("/dashboard");
  const canWrite = can(active.role, "customers.write");

  await io();
  const today = todayInIndia();
  const tomorrow = addDays(today, 1);
  if (canWrite) await refreshQueue(active.workshopId);
  const [tasks, upcoming] = await Promise.all([getQueue(active.workshopId, today), countUpcoming(active.workshopId, today, addDays(today, 7))]);

  const kinds = TASK_KINDS.filter((k) => tasks.some((t) => t.kind === k));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-[28px] leading-tight font-semibold">Follow-ups</h1>
        <p className="text-muted">
          Calls and messages for today: service reminders, after-service checks and renewals. Messages open on your phone with the text
          ready, so you can read it before sending.
        </p>
      </div>
      <FollowUpTabs current="/follow-ups" />

      {tasks.length === 0 ? (
        <section className="card flex flex-col gap-2 p-6">
          <p className="flex items-center gap-3 text-ink-soft">
            <Icon name="check" size={20} className="text-success-ink" />
            No follow-ups left for today.
          </p>
          <p className="text-sm text-muted">
            <span className="num">{upcoming}</span> more coming up in the next 7 days. The lapsed list has customers worth a call when you have time.
          </p>
        </section>
      ) : (
        <>
          <p className="text-sm text-muted">
            <span className="num font-semibold text-ink">{tasks.length}</span> to do today
            {kinds.length > 1 && <> ({kinds.map((k) => `${tasks.filter((t) => t.kind === k).length} ${TASK_KIND_LABELS[k].toLowerCase()}`).join(", ")})</>}
            {upcoming > 0 && <> · <span className="num">{upcoming}</span> more in the next 7 days</>}
          </p>
          <ul className="flex flex-col gap-3">
            {tasks.slice(0, SHOWN).map((t) => (
              <TaskCard key={t.id} task={t} outletName={active.name} daysUntilDue={daysUntil(t.dueOn)} today={today} tomorrow={tomorrow} canWrite={canWrite} />
            ))}
          </ul>
          {tasks.length > SHOWN && (
            <p className="text-sm text-muted">
              Showing the oldest <span className="num">{SHOWN}</span>. The rest appear as you finish these.
            </p>
          )}
        </>
      )}
    </div>
  );
}
