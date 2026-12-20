import type { Metadata } from "next";
import { Suspense } from "react";
import { getStaffContext } from "@/lib/auth/dal";
import { ROLE_LABELS, ROLE_SUMMARIES } from "@/lib/auth/roles";

export const metadata: Metadata = { title: "Dashboard · Carage" };

export default function DashboardPage() {
  return (
    <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  const { user, active } = await getStaffContext();

  if (!active) {
    return (
      <section className="flex flex-col gap-3">
        <h1 className="text-2xl font-semibold">No outlet access yet</h1>
        <p className="text-zinc-600 dark:text-zinc-400">
          You&apos;re signed in as {user.phone ? `+${user.phone}` : user.email}, but no outlet has added you.
          Ask your manager to invite this {user.phone ? "mobile number" : "email"} from the Team page, then sign in again.
        </p>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-4">
      <div>
        {active.organizationName && <p className="text-sm text-zinc-500">{active.organizationName}</p>}
        <h1 className="text-2xl font-semibold">{active.name}</h1>
      </div>
      <div className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        <p className="font-medium">You&apos;re signed in as {ROLE_LABELS[active.role]}</p>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">{ROLE_SUMMARIES[active.role]}</p>
      </div>
      <p className="text-sm text-zinc-500">Check-in, job cards and billing screens come next.</p>
    </section>
  );
}
