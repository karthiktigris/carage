"use client";

import { startTransition, useActionState, useState } from "react";
import { Icon } from "@/components/icons";
import { addCar, scanNewCar, type PrefillState } from "../actions";
import { CarForm } from "../car-form";
import { prepareScanFiles } from "../scan-files";

type Make = { id: string; name: string };

/** "Add your car", with an optional photo of the RC or policy to fill it in. */
export function NewCarForm({ makes }: { makes: Make[] }) {
  const [scan, scanAction, pending] = useActionState<PrefillState, FormData>(scanNewCar, {});
  const [preparing, setPreparing] = useState(false);
  const busy = pending || preparing;

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    if (picked.length === 0) return;
    setPreparing(true);
    const files = await prepareScanFiles(picked);
    setPreparing(false);
    const fd = new FormData();
    for (const file of files) fd.append("file", file);
    e.target.value = "";
    startTransition(() => scanAction(fd));
  }

  return (
    <>
      <div className="card flex flex-col gap-3 p-4">
        <div>
          <h2 className="font-semibold">Fill in from your RC or insurance</h2>
          <p className="text-sm text-muted">Take a photo or pick the PDF. We fill in what we can read, and you check it before adding the car.</p>
        </div>
        <label className={`btn-secondary ${busy ? "pointer-events-none opacity-60" : ""}`}>
          <Icon name="camera" size={20} />
          {preparing ? "Preparing…" : pending ? "Reading…" : "Photo or PDF of RC or policy"}
          <input type="file" accept="image/*,application/pdf" multiple className="sr-only" onChange={onFile} disabled={busy} />
        </label>
        {pending && <p className="text-sm text-muted">This takes a few seconds.</p>}
        {!busy && scan.error && (
          <p role="alert" className="text-sm font-medium text-danger-ink">
            {scan.error}
          </p>
        )}
        {!busy && scan.filled && (
          <p role="status" className="text-sm text-ink">
            Filled in {scan.filled.join(", ")}. Check them below.
          </p>
        )}
        {!busy &&
          scan.warnings?.map((w) => (
            <p key={w} className="rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-900">
              {w}
            </p>
          ))}
      </div>
      <CarForm key={scan.at ?? 0} action={addCar} makes={makes} linked={false} defaults={scan.values ?? {}} submitLabel="Add to garage" />
    </>
  );
}
