"use client";

import { useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icons";
import { SignaturePad, type SignaturePadHandle } from "@/components/signature-pad";
import { VinInput } from "@/components/vin-input";
import { BELONGINGS, FUEL_LEVELS, PHOTO_LABELS, REQUIRED_SHOTS, type PhotoKind } from "@/lib/jobs/check-in";
import { compressImage } from "@/lib/media/compress";
import { createClient } from "@/lib/supabase/client";
import { checkIn, type CheckInState } from "./actions";

type Photo = {
  key: string;
  kind: PhotoKind;
  status: "uploading" | "done" | "error";
  preview: string;
  path?: string;
  error?: string;
};

const BUCKET = "job-media";

/** Unique file name inside the job card's folder. */
function fileKey(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p role="alert" className="text-sm font-medium text-danger-ink">{message}</p>;
}

function Section({ step, title, hint, children }: { step: number; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="card flex flex-col gap-4 p-5" aria-labelledby={`step-${step}`}>
      <div className="flex items-start gap-3">
        <span className="num flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary">{step}</span>
        <div className="flex flex-col gap-0.5">
          <h2 id={`step-${step}`} className="text-lg font-semibold">{title}</h2>
          {hint && <p className="text-sm text-muted">{hint}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

export function CheckInForm({
  workshopId,
  vehicleId,
  vinPending,
  hasOwner,
  ownerName,
  lastOdometer,
  whatsappOptIn,
  booking = null,
}: {
  workshopId: string;
  vehicleId: string;
  vinPending: boolean;
  hasOwner: boolean;
  ownerName: string;
  lastOdometer: number | null;
  whatsappOptIn: boolean;
  /** Set when checking in a car booked from the DRVYN app. */
  booking?: { id: string; complaint: string } | null;
}) {
  const [state, action, pending] = useActionState<CheckInState, FormData>(checkIn, {});
  const [, startTransition] = useTransition();
  const [uploadingSig, setUploadingSig] = useState(false);
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  // A field's server error clears as soon as the advisor changes that field.
  const [touched, setTouched] = useState<{ for: CheckInState; names: string[] }>({ for: state, names: [] });
  const touchedNames = touched.for === state ? touched.names : [];
  const markTouched = (name: string) =>
    setTouched((t) => ({ for: state, names: t.for === state ? [...t.names, name] : [name] }));
  const serverErrors = Object.fromEntries(Object.entries(state.errors ?? {}).filter(([k]) => !touchedNames.includes(k)));
  const errors: Record<string, string> = { ...serverErrors, ...localErrors };
  const formRef = useRef<HTMLFormElement>(null);

  // After the server answers with problems, bring the first one into view.
  useEffect(() => {
    if (!state.errors) return;
    formRef.current?.querySelector("[role=alert]")?.closest("section")?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [state]);

  // The job card's id is made here so photos can upload into its folder
  // before the card exists. Created on first use, not during render.
  const jobIdRef = useRef<string | null>(null);
  const jobId = () => (jobIdRef.current ??= crypto.randomUUID());

  const [odometer, setOdometer] = useState("");
  const [fuel, setFuel] = useState<number | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [signedName, setSignedName] = useState(ownerName);
  const signature = useRef<SignaturePadHandle>(null);
  const sigLabel = useId();

  const odoNumber = Number(odometer.replace(/[\s,]/g, ""));
  const odoBelowLast = odometer !== "" && lastOdometer != null && odoNumber < lastOdometer;

  async function addPhoto(kind: PhotoKind, file: File, replaceKey?: string) {
    const key = fileKey(kind);
    const preview = URL.createObjectURL(file);
    setPhotos((ps) => [
      ...ps.filter((p) => p.key !== replaceKey && (kind === "damage" || kind === "other" || p.kind !== kind)),
      { key, kind, status: "uploading", preview },
    ]);
    try {
      const blob = await compressImage(file);
      const path = `${workshopId}/${jobId()}/${key}.jpg`;
      const { error } = await createClient().storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg" });
      if (error) throw error;
      setPhotos((ps) => ps.map((p) => (p.key === key ? { ...p, status: "done", path } : p)));
    } catch (e) {
      const message = e instanceof Error && /bucket/i.test(e.message)
        ? "Photo storage isn't set up yet."
        : "Upload failed. Tap to retake.";
      setPhotos((ps) => ps.map((p) => (p.key === key ? { ...p, status: "error", error: message } : p)));
    }
  }

  function removePhoto(key: string) {
    setPhotos((ps) => ps.filter((p) => p.key !== key));
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (photos.some((p) => p.status === "uploading")) {
      setLocalErrors({ photos: "Wait for the photos to finish uploading." });
      return;
    }
    setLocalErrors({});

    // Upload the signature first; without one the server reports it along with any other missing fields.
    if (signature.current && !signature.current.isEmpty()) {
      setUploadingSig(true);
      try {
        const blob = await signature.current.toBlob();
        if (!blob) throw new Error("empty");
        const path = `${workshopId}/${jobId()}/${fileKey("signature")}.png`;
        const { error } = await createClient().storage.from(BUCKET).upload(path, blob, { contentType: "image/png" });
        if (error) throw error;
        fd.set("signaturePath", path);
      } catch (err) {
        setUploadingSig(false);
        setLocalErrors({
          signature: err instanceof Error && /bucket/i.test(err.message)
            ? "Photo storage isn't set up yet, so the signature can't be saved."
            : "The signature didn't upload. Check the connection and try again.",
        });
        return;
      }
      setUploadingSig(false);
    }

    fd.set("jobId", jobId());
    fd.set("photos", JSON.stringify(photos.filter((p) => p.status === "done").map((p) => ({ kind: p.kind, path: p.path }))));
    startTransition(() => action(fd));
  }

  const busy = pending || uploadingSig;
  const extraPhotos = photos.filter((p) => p.kind === "damage" || p.kind === "other");
  let step = 0;

  return (
    <form
      ref={formRef}
      onSubmit={onSubmit}
      onChange={(e) => {
        const name = (e.target as unknown as { name?: string }).name;
        if (name) markTouched(name);
      }} className="flex flex-col gap-4 pb-24 md:pb-0" noValidate>
      <input type="hidden" name="vehicleId" value={vehicleId} />
      {booking && <input type="hidden" name="bookingId" value={booking.id} />}

      {(vinPending || !hasOwner) && (
        <Section step={++step} title="Vehicle details" hint="Needed before the first job card on this car.">
          {vinPending && <VinInput required error={errors.vin} />}
          {!hasOwner && (
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="label">
                <span>Owner&apos;s mobile <span className="text-danger-ink">*</span></span>
                <input name="ownerPhone" type="tel" inputMode="numeric" className="field num" aria-invalid={!!errors.ownerPhone} />
                <FieldError message={errors.ownerPhone} />
              </label>
              <label className="label">
                <span>Owner&apos;s name <span className="text-danger-ink">*</span></span>
                <input name="ownerName" className="field" aria-invalid={!!errors.ownerName} onChange={(e) => setSignedName(e.target.value)} />
                <FieldError message={errors.ownerName} />
              </label>
            </div>
          )}
        </Section>
      )}

      <Section step={++step} title="Odometer and fuel">
        <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
          <label className="label">
            <span>Odometer (km) <span className="text-danger-ink">*</span></span>
            <input
              name="odometer"
              inputMode="numeric"
              autoComplete="off"
              value={odometer}
              onChange={(e) => setOdometer(e.target.value.replace(/[^\d,\s]/g, ""))}
              className="field num text-xl"
              placeholder={lastOdometer != null ? String(lastOdometer) : "61250"}
              aria-invalid={!!errors.odometer}
            />
            {lastOdometer != null && (
              <span className={`text-[13px] font-normal ${odoBelowLast ? "text-amber-800" : "text-muted"}`}>
                {odoBelowLast ? "Lower than the last reading of " : "Last reading "}
                <span className="num">{lastOdometer.toLocaleString("en-IN")}</span> km
                {odoBelowLast && ". Check the reading, or the meter may have been replaced."}
              </span>
            )}
            <FieldError message={errors.odometer} />
          </label>
          <fieldset className="flex flex-col gap-1.5" aria-invalid={!!errors.fuel}>
            <legend className="mb-1.5 text-sm font-semibold text-ink-soft">
              Fuel level <span className="text-danger-ink">*</span>
            </legend>
            <div className="grid grid-cols-5 gap-2">
              {FUEL_LEVELS.map((f) => (
                <label
                  key={f.pct}
                  className={`flex min-h-12 cursor-pointer items-center justify-center rounded-[10px] border text-base font-semibold transition-colors duration-150 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-primary/25 ${fuel === f.pct ? "border-primary bg-primary text-white" : "border-line-strong bg-surface text-ink hover:bg-canvas"}`}
                >
                  <input type="radio" name="fuel" value={f.pct} checked={fuel === f.pct} onChange={() => setFuel(f.pct)} className="sr-only" />
                  {f.label}
                </label>
              ))}
            </div>
            <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-line">
              <div className="h-full rounded-full bg-accent transition-[width] duration-150" style={{ width: `${fuel ?? 0}%` }} />
            </div>
            <FieldError message={errors.fuel} />
          </fieldset>
        </div>
      </Section>

      <Section step={++step} title="Customer's complaint" hint="In the customer's words. Add one line per problem.">
        <label className="label">
          <span className="sr-only">Complaint</span>
          <textarea name="complaint" rows={3} defaultValue={booking?.complaint} className="field py-3" placeholder={"Noise from front brakes\nAC not cooling"} />
        </label>
      </Section>

      <Section step={++step} title="Photos" hint="Walk around the car. Photograph every scratch and dent the customer agrees is already there.">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {REQUIRED_SHOTS.map((kind) => (
            <li key={kind}>
              <PhotoTile kind={kind} photo={photos.find((p) => p.kind === kind)} onFile={(f) => addPhoto(kind, f)} onRemove={removePhoto} />
            </li>
          ))}
          {extraPhotos.map((p) => (
            <li key={p.key}>
              <PhotoTile kind={p.kind} photo={p} onFile={(f) => addPhoto(p.kind, f, p.key)} onRemove={removePhoto} />
            </li>
          ))}
          <li>
            <AddPhotoTile onFile={(f) => addPhoto("damage", f)} />
          </li>
        </ul>
        <div data-error={errors.photos ? true : undefined}>
          <FieldError message={errors.photos} />
        </div>
      </Section>

      <Section step={++step} title="Belongings in the car" hint="Tick what the customer leaves in the car.">
        <div className="flex flex-wrap gap-2">
          {BELONGINGS.map((b) => (
            <label
              key={b}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-line-strong bg-surface px-4 text-sm font-semibold has-[:checked]:border-primary has-[:checked]:bg-primary-soft has-[:checked]:text-primary has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-primary/25"
            >
              <input type="checkbox" name="belongings" value={b} className="size-4 accent-primary" />
              {b}
            </label>
          ))}
        </div>
        <label className="label">
          Anything else
          <input name="belongingsOther" className="field" placeholder="Child seat, sunglasses" />
        </label>
      </Section>

      <Section step={++step} title="Delivery and updates">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="label">
            Promised delivery (optional)
            <input name="promisedAt" type="datetime-local" className="field" aria-invalid={!!errors.promisedAt} />
            <FieldError message={errors.promisedAt} />
          </label>
          {!whatsappOptIn && (
            <label className="flex min-h-12 cursor-pointer items-start gap-3 self-end rounded-[10px] border border-line-strong p-3">
              <input type="checkbox" name="whatsappConsent" className="mt-0.5 size-5 shrink-0 accent-primary" />
              <span className="text-sm">
                <span className="font-semibold">Customer agrees to job updates on WhatsApp</span>
                <span className="block text-muted">Estimates, approvals and ready-for-pickup messages. Logged as consent.</span>
              </span>
            </label>
          )}
        </div>
      </Section>

      <Section step={++step} title="Customer's signature">
        <p id={sigLabel} className="rounded-[10px] bg-canvas p-3 text-sm text-ink-soft">
          I confirm the odometer reading, fuel level, belongings and the condition shown in the photos, and I authorise the
          workshop to inspect the vehicle and prepare an estimate. No work beyond inspection is done without my approval.
        </p>
        <div data-error={errors.signature ? true : undefined}>
          <SignaturePad ref={signature} labelledBy={sigLabel} onDraw={() => { markTouched("signature"); setLocalErrors((l) => ({ ...l, signature: "" })); }} />
          <FieldError message={errors.signature} />
        </div>
        <label className="label">
          <span>Name of the person signing <span className="text-danger-ink">*</span></span>
          <input name="signedName" value={signedName} onChange={(e) => setSignedName(e.target.value)} className="field" aria-invalid={!!errors.signedName} />
          <FieldError message={errors.signedName} />
        </label>
      </Section>

      <div className="fixed inset-x-0 bottom-16 z-10 border-t border-line bg-surface/95 p-3 backdrop-blur md:static md:border-0 md:bg-transparent md:p-0">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3">
          <button disabled={busy} className="btn-primary flex-1 md:flex-none">
            <Icon name="checkIn" size={20} />
            {uploadingSig ? "Saving signature…" : pending ? "Opening job card…" : "Check in and open job card"}
          </button>
          {errors.form && <p role="alert" className="text-sm font-medium text-danger-ink">{errors.form}</p>}
          {!errors.form && Object.values(errors).some(Boolean) && (
            <p role="alert" className="text-sm font-medium text-danger-ink">Fix the items marked above.</p>
          )}
        </div>
      </div>
    </form>
  );
}

function PhotoTile({
  kind,
  photo,
  onFile,
  onRemove,
}: {
  kind: PhotoKind;
  photo?: Photo;
  onFile: (f: File) => void;
  onRemove: (key: string) => void;
}) {
  const inputId = useId();
  return (
    <div className="relative">
      <label
        htmlFor={inputId}
        className={`flex aspect-[4/3] cursor-pointer flex-col items-center justify-center gap-1.5 overflow-hidden rounded-[10px] border text-sm font-semibold transition-colors duration-150 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-primary/25 ${photo ? "border-line" : "border-dashed border-line-strong bg-canvas text-ink-soft hover:bg-primary-soft/40"}`}
      >
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- local preview of a just-taken photo
          <img src={photo.preview} alt={`${PHOTO_LABELS[kind]} photo`} className="size-full object-cover" />
        ) : (
          <>
            <Icon name="camera" size={26} />
            {PHOTO_LABELS[kind]}
          </>
        )}
        <input
          id={inputId}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onFile(f);
            e.target.value = "";
          }}
        />
      </label>
      {photo && (
        <>
          <span
            className={`absolute bottom-2 left-2 chip ${photo.status === "done" ? "bg-green-100 text-success-ink" : photo.status === "error" ? "bg-red-100 text-danger-ink" : "bg-surface text-ink-soft"}`}
          >
            {photo.status === "done" && <Icon name="check" size={14} />}
            {photo.status === "error" && <Icon name="alert" size={14} />}
            {photo.status === "done" ? PHOTO_LABELS[kind] : photo.status === "error" ? photo.error : "Uploading…"}
          </span>
          {(kind === "damage" || kind === "other") && (
            <button
              type="button"
              onClick={() => onRemove(photo.key)}
              aria-label={`Remove ${PHOTO_LABELS[kind].toLowerCase()} photo`}
              className="absolute top-1.5 right-1.5 flex size-11 items-center justify-center rounded-full bg-surface/90 text-ink shadow-sm"
            >
              <Icon name="close" size={18} />
            </button>
          )}
        </>
      )}
    </div>
  );
}

function AddPhotoTile({ onFile }: { onFile: (f: File) => void }) {
  const inputId = useId();
  return (
    <label
      htmlFor={inputId}
      className="flex aspect-[4/3] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[10px] border border-dashed border-accent bg-amber-50 text-sm font-semibold text-amber-800 hover:bg-amber-100 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-primary/25"
    >
      <Icon name="plus" size={26} />
      Add damage photo
      <input
        id={inputId}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = "";
        }}
      />
    </label>
  );
}
