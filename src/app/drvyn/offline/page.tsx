import type { Metadata } from "next";

export const metadata: Metadata = { title: "Offline" };

/** Shown by the service worker when a page isn't saved on the phone and there's no signal. */
export default function OfflinePage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-6 py-12">
      <p className="text-2xl font-bold tracking-[0.25em]">DRVYN</p>
      <h1 className="text-2xl font-semibold">You&apos;re offline</h1>
      <p className="text-muted">
        This page isn&apos;t saved on your phone yet. Pages you&apos;ve opened before still work, and fuel or expense entries you add
        are kept on the phone until you&apos;re back online.
      </p>
      <a href="/drvyn/garage" className="btn-primary">Open your garage</a>
    </main>
  );
}
