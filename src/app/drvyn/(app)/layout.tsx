import Link from "next/link";
import { Suspense } from "react";
import { OfflineSync } from "./offline-sync";
import { OwnerNav } from "./owner-nav";

export default function OwnerAppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="bg-ink text-white print:hidden">
        <div className="mx-auto flex h-14 max-w-xl items-center justify-between px-5">
          <Link href="/drvyn/garage" className="text-lg font-bold tracking-[0.25em]">DRVYN</Link>
        </div>
      </header>
      <OfflineSync />
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 px-5 pt-5 pb-28 print:pb-0">
        <Suspense fallback={<p className="text-muted">Loading…</p>}>{children}</Suspense>
      </main>
      <Suspense fallback={null}>
        <OwnerNav />
      </Suspense>
    </>
  );
}
