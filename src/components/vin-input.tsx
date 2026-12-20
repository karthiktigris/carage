"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { checkVin, normalizeVin } from "@/lib/vehicle/vin";
import { vinFromBarcode } from "@/lib/vehicle/vin-barcode";

type BarcodeDetectorLike = { detect(source: CanvasImageSource): Promise<{ rawValue: string }[]> };
declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => BarcodeDetectorLike;
  }
}

/**
 * VIN field with live checks: length, characters (no I, O or Q) and the
 * check digit, which is only a warning because many Indian VINs don't use it.
 * Offers a camera scan where the browser can read barcodes (Chrome on Android).
 */
export function VinInput({
  name = "vin",
  defaultValue = "",
  required = false,
  error,
  label = "VIN (chassis number)",
}: {
  name?: string;
  defaultValue?: string;
  required?: boolean;
  error?: string;
  label?: string;
}) {
  const id = useId();
  const [value, setValue] = useState(defaultValue);
  const [canScan, setCanScan] = useState(false);
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    // Feature detection has to wait for the browser.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCanScan(typeof window !== "undefined" && "BarcodeDetector" in window && !!navigator.mediaDevices?.getUserMedia);
  }, []);

  const vin = normalizeVin(value);
  const check = vin ? checkVin(vin) : null;
  let hint: { tone: "muted" | "warn" | "ok" | "error"; text: string };
  if (!vin) hint = { tone: "muted", text: "17 letters and digits, from the chassis plate or RC. Never I, O or Q." };
  else if (/[IOQ]/.test(vin)) hint = { tone: "error", text: "VINs never use I, O or Q. Check for 1 or 0." };
  else if (check && !check.ok && check.reason === "characters") hint = { tone: "error", text: "Only letters and digits." };
  else if (vin.length < 17) hint = { tone: "muted", text: `${vin.length} of 17 characters` };
  else if (vin.length > 17) hint = { tone: "error", text: `${vin.length} characters: a VIN has exactly 17.` };
  else if (check?.ok && !check.checkDigitValid)
    hint = { tone: "warn", text: "Check digit doesn't match. Many Indian VINs don't use one, so compare with the chassis plate and carry on if it matches." };
  else hint = { tone: "ok", text: "Looks right." };

  const toneClass = {
    muted: "text-muted",
    warn: "text-amber-800",
    ok: "text-success-ink",
    error: "text-danger-ink",
  }[hint.tone];

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-ink-soft">
        {label}
        {required && <span className="text-danger-ink"> *</span>}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          name={name}
          value={value}
          onChange={(e) => setValue(e.target.value.toUpperCase())}
          required={required}
          maxLength={24}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={hint.tone === "error" || !!error}
          aria-describedby={`${id}-hint`}
          className="field num tracking-wider uppercase"
          placeholder="MA3EWDE1S00123456"
        />
        {canScan && (
          <button type="button" className="btn-secondary shrink-0 px-4" onClick={() => setScanning(true)}>
            <Icon name="scan" size={20} />
            <span className="hidden sm:inline">Scan</span>
          </button>
        )}
      </div>
      <p id={`${id}-hint`} className={`text-sm ${toneClass}`} role={hint.tone === "error" ? "alert" : undefined}>
        {hint.text}
      </p>
      {error && <p role="alert" className="text-sm font-medium text-danger-ink">{error}</p>}
      {scanning && (
        <VinScanner
          onClose={() => setScanning(false)}
          onFound={(found) => {
            setValue(found);
            setScanning(false);
          }}
        />
      )}
    </div>
  );
}

function VinScanner({ onClose, onFound }: { onClose: () => void; onFound: (vin: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const Detector = window.BarcodeDetector;
    if (!Detector) return;
    const detector = new Detector({ formats: ["code_39", "code_128", "data_matrix", "qr_code", "pdf417"] });

    async function tick() {
      if (stopped || !videoRef.current) return;
      try {
        const codes = await detector.detect(videoRef.current);
        for (const c of codes) {
          const vin = vinFromBarcode(c.rawValue);
          if (vin) {
            onFound(vin);
            return;
          }
        }
      } catch {
        // frame not ready yet
      }
      timer = setTimeout(tick, 250);
    }

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" } })
      .then(async (s) => {
        stream = s;
        if (stopped || !videoRef.current) return;
        videoRef.current.srcObject = s;
        await videoRef.current.play();
        tick();
      })
      .catch(() => setProblem("Camera not available. Allow camera access, or type the VIN."));

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onFound]);

  return (
    <div role="dialog" aria-modal="true" aria-label="Scan VIN barcode" className="fixed inset-0 z-50 flex flex-col bg-ink/90 p-4">
      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-3">
        <div className="flex items-center justify-between text-white">
          <p className="font-semibold">Point the camera at the VIN barcode</p>
          <button type="button" onClick={onClose} className="btn min-h-11 px-3 text-white hover:bg-white/10" aria-label="Close scanner">
            <Icon name="close" size={22} />
          </button>
        </div>
        <video ref={videoRef} playsInline muted className="w-full flex-1 rounded-xl bg-black object-cover" />
        <p className="text-sm text-white/80">
          {problem ?? "Works with the barcode on the door pillar or windscreen label. If nothing is found, type the VIN instead."}
        </p>
      </div>
    </div>
  );
}
