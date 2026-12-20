import { Suspense } from "react";
import { StaffHeader } from "./staff-header";

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense fallback={<div className="h-12 border-b border-zinc-200 dark:border-zinc-800" />}>
        <StaffHeader />
      </Suspense>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 py-10">
        <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>{children}</Suspense>
      </main>
    </>
  );
}
