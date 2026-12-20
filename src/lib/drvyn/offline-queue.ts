// Entries saved on the phone while offline, sent when the signal returns.
// Browser-only (localStorage).
const KEY = "drvyn-pending-entries";

export type Pending = Record<string, unknown> & { clientId: string };

export function readQueue(): Pending[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function writeQueue(items: Pending[]) {
  localStorage.setItem(KEY, JSON.stringify(items));
  window.dispatchEvent(new Event("drvyn-queue"));
}

export function enqueue(entry: Pending) {
  writeQueue([...readQueue().filter((e) => e.clientId !== entry.clientId), entry]);
}

/** Sends one entry; returns "saved", "invalid" (with errors) or "offline" (kept on the phone). */
export async function sendEntry(entry: Pending): Promise<{ status: "saved" } | { status: "invalid"; errors: Record<string, string> } | { status: "offline" }> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    enqueue(entry);
    return { status: "offline" };
  }
  try {
    const res = await fetch("/drvyn/api/entries", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(entry) });
    if (res.status === 401) return { status: "invalid", errors: { form: "You've been signed out. Sign in again to save." } };
    if (!res.ok) throw new Error(String(res.status));
    const { results } = (await res.json()) as { results: { ok: boolean; errors?: Record<string, string> }[] };
    return results[0]?.ok ? { status: "saved" } : { status: "invalid", errors: results[0]?.errors ?? { form: "Couldn't save." } };
  } catch {
    enqueue(entry);
    return { status: "offline" };
  }
}

/** Sends everything waiting. Entries the server refuses are dropped so they don't block the rest. */
export async function flushQueue(): Promise<number> {
  const items = readQueue();
  if (!items.length || !navigator.onLine) return 0;
  try {
    const res = await fetch("/drvyn/api/entries", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(items) });
    if (!res.ok) return 0;
    const { results } = (await res.json()) as { results: { clientId: string; ok: boolean }[] };
    const done = new Set(results.map((r) => r.clientId));
    writeQueue(readQueue().filter((e) => !done.has(e.clientId)));
    return results.filter((r) => r.ok).length;
  } catch {
    return 0;
  }
}
