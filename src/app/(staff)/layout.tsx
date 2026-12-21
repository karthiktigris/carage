import { Suspense } from "react";
import { StaffHeader, StaffHeaderFallback } from "./staff-header";
import { StaffNav, StaffNavFallback } from "./staff-nav";

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-1">
      <Suspense fallback={<StaffNavFallback />}>
        <StaffNav />
      </Suspense>
      <div className="flex min-w-0 flex-1 flex-col">
        <Suspense fallback={<StaffHeaderFallback />}>
          <StaffHeader />
        </Suspense>
        <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 pt-6 pb-28 md:px-8 md:pt-8 md:pb-10 print:max-w-none print:p-0">
          <Suspense fallback={<p className="text-muted">Loading…</p>}>{children}</Suspense>
        </main>
      </div>
    </div>
  );
}
