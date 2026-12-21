// Sends a photo or PDF of a car document to Claude and returns what it read.
// Server-side only: it uses ANTHROPIC_API_KEY.

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { SCAN_KIND_LABEL, SCAN_SYSTEM_PROMPT, ScanResult, type ScanKind } from "./scan";

export const SCAN_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
export const SCAN_MAX_BYTES = 4 * 1024 * 1024;

export type ScanOutcome = { ok: true; result: ScanResult } | { ok: false; error: string };

export function scanningEnabled(): boolean {
  return !!process.env.ANTHROPIC_API_KEY;
}

export async function readDocument(kind: ScanKind, file: { type: string; data: string }): Promise<ScanOutcome> {
  if (!scanningEnabled()) return { ok: false, error: "Scanning isn't switched on yet. Type the details in under Update details." };

  const source =
    file.type === "application/pdf"
      ? ({ type: "document", source: { type: "base64", media_type: "application/pdf", data: file.data } } as const)
      : ({
          type: "image",
          source: { type: "base64", media_type: file.type as (typeof SCAN_IMAGE_TYPES)[number], data: file.data },
        } as const);

  const client = new Anthropic();
  try {
    const response = await client.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SCAN_SYSTEM_PROMPT,
      output_config: { effort: "medium", format: betaZodOutputFormat(ScanResult) },
      messages: [
        {
          role: "user",
          content: [source, { type: "text", text: `The owner says this is their ${SCAN_KIND_LABEL[kind].title}. Read it.` }],
        },
      ],
    });
    if (response.stop_reason === "refusal") return { ok: false, error: "We couldn't read that one. Try another photo." };
    if (!response.parsed_output) return { ok: false, error: "We couldn't read that one. Try a clearer photo of the whole page." };
    return { ok: true, result: response.parsed_output };
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) return { ok: false, error: "Lots of scans right now. Try again in a minute." };
    if (error instanceof Anthropic.BadRequestError) return { ok: false, error: "That file couldn't be read. Try a JPG photo or a PDF under 4 MB." };
    if (error instanceof Anthropic.AuthenticationError) return { ok: false, error: "Scanning isn't set up correctly yet. Type the details in under Update details." };
    if (error instanceof Anthropic.APIError) return { ok: false, error: "Scanning is having trouble right now. Try again shortly." };
    throw error;
  }
}
