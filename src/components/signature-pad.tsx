"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";

export type SignaturePadHandle = {
  isEmpty(): boolean;
  toBlob(): Promise<Blob | null>;
};

/** Finger or stylus signature on a canvas. Exposes the drawing as a PNG. */
export function SignaturePad({
  ref,
  labelledBy,
  onDraw,
}: {
  ref?: Ref<SignaturePadHandle>;
  labelledBy?: string;
  onDraw?: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [hasInk, setHasInkState] = useState(false);
  // Read by the parent at submit time, so keep it in a ref as well as state.
  const inkRef = useRef(false);
  const setHasInk = (v: boolean) => {
    inkRef.current = v;
    setHasInkState(v);
  };

  useImperativeHandle(ref, () => ({
    isEmpty: () => !inkRef.current,
    toBlob: () =>
      new Promise((resolve) => {
        const c = canvasRef.current;
        if (!c || !inkRef.current) return resolve(null);
        c.toBlob((b) => resolve(b), "image/png");
      }),
  }), []);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    let lastWidth = 0;
    const resize = () => {
      const { width, height } = c.getBoundingClientRect();
      // Phones fire resize when the address bar hides on scroll: only redo the
      // canvas when its width really changed, and keep what was drawn.
      if (Math.round(width) === lastWidth) return;
      lastWidth = Math.round(width);
      const ratio = window.devicePixelRatio || 1;
      const copy = document.createElement("canvas");
      copy.width = c.width;
      copy.height = c.height;
      if (c.width && c.height) copy.getContext("2d")!.drawImage(c, 0, 0);
      c.width = Math.round(width * ratio);
      c.height = Math.round(height * ratio);
      const ctx = c.getContext("2d")!;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.lineWidth = 2.5;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#0f172a";
      if (copy.width && copy.height) ctx.drawImage(copy, 0, 0, width, (copy.height / copy.width) * width);
    };
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  function point(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function start(e: React.PointerEvent<HTMLCanvasElement>) {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // some browsers refuse capture for pen or synthetic events; drawing still works
    }
    drawing.current = true;
    last.current = point(e);
    const ctx = e.currentTarget.getContext("2d")!;
    ctx.beginPath();
    ctx.arc(last.current.x, last.current.y, 1, 0, Math.PI * 2);
    ctx.fillStyle = "#0f172a";
    ctx.fill();
    if (!inkRef.current) onDraw?.();
    setHasInk(true);
  }

  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current || !last.current) return;
    const p = point(e);
    const ctx = e.currentTarget.getContext("2d")!;
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
  }

  function end() {
    drawing.current = false;
    last.current = null;
  }

  function clear() {
    const c = canvasRef.current;
    if (!c) return;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    setHasInk(false);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <canvas
          ref={canvasRef}
          role="img"
          aria-labelledby={labelledBy}
          aria-label={labelledBy ? undefined : "Signature area"}
          className="h-44 w-full touch-none rounded-[10px] border border-line-strong bg-surface"
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          onPointerLeave={end}
        />
        {!hasInk && (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-muted">Sign here with a finger</span>
        )}
        <span aria-hidden="true" className="pointer-events-none absolute right-6 bottom-10 left-6 border-b border-dashed border-line-strong" />
      </div>
      <button type="button" onClick={clear} disabled={!hasInk} className="btn-link self-end text-muted disabled:opacity-50">
        Clear signature
      </button>
    </div>
  );
}
