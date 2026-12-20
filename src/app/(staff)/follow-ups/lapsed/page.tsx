import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { requireActiveOutlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { isLapsedBucket, LAPSED_BUCKETS, LAPSED_LABELS, sinceLabel, type LapsedBucket } from "@/lib/crm/messages";
import { countLapsed, getLapsed, LAPSED_PAGE_SIZE, openTaskVehicleIds } from "@/lib/data/crm";
import { formatDate, formatPlate, formatRupees, todayInIndia } from "@/lib/format";
import { AddToQueueButton } from "../add-follow-up";
import { ContactLinks } from "../contact-links";
import { FollowUpTabs } from "../tabs";

export const metadata: Metadata = { title: "Lapsed customers · Carage" };

type Props = { searchParams: Promise<{ since?: string | string[]; page?: string | string[] }> };
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default function LapsedPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Lapsed searchParams={searchParams} />
    </Suspense>
  );
}

async function Lapsed({ searchParams }: Props) {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "customers.read")) redirect("/dashboard");
  const params = await searchParams;
  const sinceParam = first(params.since);
  const bucket: LapsedBucket = isLapsedBucket(sinceParam) ? sinceParam : "6-12";
  const page = Math.max(0, Number.parseInt(first(params.page) ?? "1", 10) - 1 || 0);

  await io();
  const today = todayInIndia();
  const [{ rows, total }, ...counts] = await Promise.all([
    getLapsed(active.workshopId, bucket, today, page),
    ...LAPSED_BUCKETS.map((b) => countLapsed(active.workshopId, b, today)),
  ]);
  const queued = await openTaskVehicleIds(active.workshopId, rows.map((r) => r.vehicle_id));
  const pages = Math.max(1, Math.ceil(total / LAPSED_PAGE_SIZE));
  const canWrite = can(active.role, "customers.write");
  const href = (b: LapsedBucket, p = 1) => `/follow-ups/lapsed?since=${b}${p > 1 ? `&page=${p}` : ""}`;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-[28px] leading-tight font-semibold">Lapsed customers</h1>
        <p className="text-muted">
          Cars we haven&apos;t seen for a while, biggest spenders first. Add the ones worth a call to today&apos;s follow-ups. If a car has been
          sold, mark it from the follow-up so it drops off this list.
        </p>
      </div>
      <FollowUpTabs current="/follow-ups/lapsed" />

      <nav aria-label="Time since last visit">
        <ul className="flex flex-wrap items-center gap-2">
          <li className="text-sm text-muted">Last visit:</li>
          {LAPSED_BUCKETS.map((b, i) => (
            <li key={b}>
              <Link
                href={href(b)}
                aria-current={b === bucket ? "page" : undefined}
                className={`chip min-h-11 px-4 text-sm ${b === bucket ? "bg-navy text-white" : "border border-line bg-surface text-ink-soft hover:border-line-strong"}`}
              >
                {LAPSED_LABELS[b]}
                <span className="num">{counts[i]}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {rows.length ? (
        <ul className="card divide-y divide-line">
          {rows.map((v) => {
            const car = [v.make_name, v.model_name].filter(Boolean).join(" ");
            return (
              <li key={v.vehicle_id} className="flex flex-col gap-3 px-4 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <Link href={`/customers/${v.customer_id}`} className="font-semibold hover:underline">{v.customer_name}</Link>
                    <span className="text-sm text-muted">
                      <Link href={`/vehicles/${v.vehicle_id}`} className="num font-semibold tracking-wide text-ink-soft hover:underline">
                        {formatPlate(v.registration_no)}
                      </Link>
                      {car && ` · ${car}`}
                    </span>
                    <span className="text-sm text-ink-soft">
                      Last visit {formatDate(v.last_visit_on)} ({sinceLabel(v.last_visit_on, today)}) · <span className="num">{v.visits}</span>{" "}
                      {v.visits === 1 ? "visit" : "visits"} · <span className="num">{formatRupees(v.total_spent)}</span> spent
                      {Number(v.amount_due) > 0 && (
                        <span className="font-medium text-danger-ink"> · <span className="num">{formatRupees(v.amount_due)}</span> due</span>
                      )}
                    </span>
                  </div>
                  {queued.has(v.vehicle_id) ? (
                    <span className="chip bg-primary-soft text-primary">On follow-ups</span>
                  ) : (
                    canWrite && (
                      <AddToQueueButton
                        customerId={v.customer_id!}
                        vehicleId={v.vehicle_id}
                        kind="lapsed"
                        lastVisitOn={v.last_visit_on}
                        reason={`Last visit ${formatDate(v.last_visit_on)}`}
                      />
                    )
                  )}
                </div>
                <ContactLinks
                  target={{
                    kind: "lapsed",
                    customerName: v.customer_name,
                    phone: v.phone,
                    email: v.email,
                    whatsappOptIn: v.whatsapp_opt_in ?? false,
                    remindersConsent: v.reminders_consent,
                    registrationNo: v.registration_no,
                    vehicleName: car || null,
                    date: null,
                    outletName: active.name,
                    today,
                  }}
                />
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="card p-4 text-muted">No cars in this range.</p>
      )}

      {pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-between gap-3">
          {page > 0 ? <Link href={href(bucket, page)} className="btn-secondary btn-sm">Previous</Link> : <span />}
          <span className="text-sm text-muted">
            Page <span className="num">{page + 1}</span> of <span className="num">{pages}</span>
          </span>
          {page + 1 < pages ? <Link href={href(bucket, page + 2)} className="btn-secondary btn-sm">Next</Link> : <span />}
        </nav>
      )}
    </div>
  );
}
