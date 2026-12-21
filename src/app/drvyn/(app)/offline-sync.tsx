"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { flushQueue, readQueue } from "@/lib/drvyn/offline-queue";

/**
 * Registers the DRVYN service worker (so the app opens without signal) and
 * sends entries saved offline once the connection is back.
 */
export function OfflineSync() {
  const router = useRouter();
  const [waiting, setWaiting] = useState(0);
  const [online, setOnline] = useState(true);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/drvyn/sw.js", { scope: "/drvyn/" }).catch(() => {});
    }
    const count = () => setWaiting(readQueue().length);
    const sync = async () => {
      setOnline(navigator.onLine);
      if (!navigator.onLine) return;
      const sent = await flushQueue();
      count();
      if (sent > 0) router.refresh();
    };
    count();
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    window.addEventListener("drvyn-queue", count);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
      window.removeEventListener("drvyn-queue", count);
    };
  }, [router]);

  if (online && waiting === 0) return null;
  return (
    <p role="status" className="bg-amber-100 px-5 print:hidden py-2 text-center text-sm font-medium text-amber-900">
      {!online ? "You're offline. " : ""}
      {waiting > 0
        ? `${waiting} ${waiting === 1 ? "entry is" : "entries are"} saved on this phone and will sync when you're back online.`
        : "New entries are kept on this phone until you're back online."}
    </p>
  );
}
