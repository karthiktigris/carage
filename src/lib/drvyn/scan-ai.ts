// Sends photos of a car document to a vision model and returns what it read.
// Server-side only. Two providers:
//  - any OpenAI-compatible endpoint (SCAN_API_URL + SCAN_API_KEY + SCAN_MODEL), tried first
//  - Claude (ANTHROPIC_API_KEY), which also reads PDFs directly

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { SCAN_KIND_LABEL, SCAN_SYSTEM_PROMPT, ScanResult, type ScanKind } from "./scan";
import { parseLooseScan, SCAN_JSON_INSTRUCTIONS } from "./scan-json";

export const SCAN_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
export const SCAN_MAX_BYTES = 4 * 1024 * 1024;
export const SCAN_MAX_FILES = 3;

export type ScanFile = { type: string; data: string };
export type ScanOutcome = { ok: true; result: ScanResult } | { ok: false; error: string };

const NOT_ON = "Scanning isn't switched on yet. Type the details in under Update details.";
const UNREADABLE = "We couldn't read that one. Try a clearer photo of the whole page.";

function openAiConfig() {
  const url = process.env.SCAN_API_URL;
  const key = process.env.SCAN_API_KEY;
  const model = process.env.SCAN_MODEL;
  return url && key && model ? { url: url.replace(/\/+$/, ""), key, model } : null;
}

export function scanningEnabled(): boolean {
  return !!openAiConfig() || !!process.env.ANTHROPIC_API_KEY;
}

/** The photos (or PDF) sent with a scan form, checked for type and size. */
export async function scanFilesFrom(fd: FormData): Promise<{ files: ScanFile[] } | { error: string }> {
  const picked = fd.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
  if (picked.length === 0) return { error: "Take a photo or choose a file." };
  if (picked.length > SCAN_MAX_FILES) return { error: `Send up to ${SCAN_MAX_FILES} photos at a time.` };
  let total = 0;
  const files: ScanFile[] = [];
  for (const file of picked) {
    if (file.type !== "application/pdf" && !(SCAN_IMAGE_TYPES as readonly string[]).includes(file.type)) return { error: "Use a photo (JPG or PNG) or a PDF." };
    total += file.size;
    if (total > SCAN_MAX_BYTES) return { error: "That's over 4 MB. Try a photo instead of a scan, or a smaller PDF." };
    files.push({ type: file.type, data: Buffer.from(await file.arrayBuffer()).toString("base64") });
  }
  return { files };
}

function askText(kind: ScanKind | null, pages: number) {
  const what = kind ? `The owner says this is their ${SCAN_KIND_LABEL[kind].title}.` : "The owner says this is their RC or insurance policy.";
  return pages > 1 ? `${what} These ${pages} images are pages or sides of it. Read it.` : `${what} Read it.`;
}

export async function readDocument(kind: ScanKind | null, files: ScanFile[]): Promise<ScanOutcome> {
  const compatible = openAiConfig();
  if (compatible) return readWithOpenAiCompatible(compatible, kind, files);
  if (process.env.ANTHROPIC_API_KEY) return readWithClaude(kind, files);
  return { ok: false, error: NOT_ON };
}

async function readWithOpenAiCompatible(
  cfg: { url: string; key: string; model: string },
  kind: ScanKind | null,
  files: ScanFile[],
): Promise<ScanOutcome> {
  if (files.some((f) => !f.type.startsWith("image/"))) return { ok: false, error: "Send a photo of the page. If you have a PDF, choose it on this page and we'll turn it into photos." };
  let res: Response;
  try {
    res = await fetch(`${cfg.url}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${cfg.key}` },
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0,
        messages: [
          { role: "system", content: `${SCAN_SYSTEM_PROMPT}\n\n${SCAN_JSON_INSTRUCTIONS}` },
          {
            role: "user",
            content: [
              ...files.map((f) => ({ type: "image_url", image_url: { url: `data:${f.type};base64,${f.data}` } })),
              { type: "text", text: askText(kind, files.length) },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(90_000),
    });
  } catch (error) {
    console.error("scan: request to", cfg.url, "failed:", error);
    return { ok: false, error: "Scanning is having trouble right now. Try again shortly." };
  }
  if (!res.ok) console.error("scan:", cfg.url, "answered", res.status, (await res.clone().text().catch(() => "")).slice(0, 300));
  if (res.status === 429) return { ok: false, error: "Lots of scans right now. Try again in a minute." };
  if (res.status === 401 || res.status === 403) return { ok: false, error: "Scanning isn't set up correctly yet. Type the details in under Update details." };
  if (res.status === 400 || res.status === 413) return { ok: false, error: "That file couldn't be read. Try a JPG photo under 4 MB." };
  if (!res.ok) return { ok: false, error: "Scanning is having trouble right now. Try again shortly." };

  const body = (await res.json().catch(() => null)) as { choices?: { message?: { content?: unknown } }[] } | null;
  const content = body?.choices?.[0]?.message?.content;
  const text = typeof content === "string" ? content : Array.isArray(content) ? content.map((c) => c?.text ?? "").join("") : "";
  const result = parseLooseScan(text);
  if (!result) console.error("scan: no usable JSON in answer:", text.slice(0, 300));
  return result ? { ok: true, result } : { ok: false, error: UNREADABLE };
}

async function readWithClaude(kind: ScanKind | null, files: ScanFile[]): Promise<ScanOutcome> {
  const blocks = files.map((f) =>
    f.type === "application/pdf"
      ? ({ type: "document", source: { type: "base64", media_type: "application/pdf", data: f.data } } as const)
      : ({ type: "image", source: { type: "base64", media_type: f.type as (typeof SCAN_IMAGE_TYPES)[number], data: f.data } } as const),
  );

  const client = new Anthropic();
  try {
    const response = await client.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SCAN_SYSTEM_PROMPT,
      output_config: { effort: "medium", format: betaZodOutputFormat(ScanResult) },
      messages: [{ role: "user", content: [...blocks, { type: "text", text: askText(kind, files.length) }] }],
    });
    if (response.stop_reason === "refusal") return { ok: false, error: "We couldn't read that one. Try another photo." };
    if (!response.parsed_output) return { ok: false, error: UNREADABLE };
    return { ok: true, result: response.parsed_output };
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) return { ok: false, error: "Lots of scans right now. Try again in a minute." };
    if (error instanceof Anthropic.BadRequestError) return { ok: false, error: "That file couldn't be read. Try a JPG photo or a PDF under 4 MB." };
    if (error instanceof Anthropic.AuthenticationError) return { ok: false, error: "Scanning isn't set up correctly yet. Type the details in under Update details." };
    if (error instanceof Anthropic.APIError) return { ok: false, error: "Scanning is having trouble right now. Try again shortly." };
    throw error;
  }
}
