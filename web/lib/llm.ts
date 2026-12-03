import "server-only";
import { env } from "./env";

/** Minimal Gemini client (Google AI Studio, REST). JSON mode with a response schema. */

export type Turn = { role: "user" | "model"; text: string };
type Schema = Record<string, unknown>;

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";

export function model() {
  return env("GEMINI_MODEL", "gemini-2.5-flash")!;
}

export class LlmError extends Error {}

export async function geminiJson<T>(system: string, turns: Turn[], schema: Schema, temperature = 0): Promise<{ data: T; ms: number; tokens: number }> {
  const key = env("GEMINI_API_KEY");
  if (!key) throw new LlmError("GEMINI_API_KEY is not set");
  const t0 = Date.now();
  const res = await fetch(`${BASE}/${model()}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: turns.map((t) => ({ role: t.role, parts: [{ text: t.text }] })),
      generationConfig: { temperature, responseMimeType: "application/json", responseSchema: schema },
    }),
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) {
    const body = await res.text();
    console.error("[sahra] gemini", res.status, body.slice(0, 300));
    throw new LlmError(res.status === 429 ? "The AI quota is used up for now. Try again in a minute." : `The AI service answered ${res.status}.`);
  }
  const j = await res.json();
  const text: string = (j.candidates?.[0]?.content?.parts ?? []).filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text ?? "").join("");
  const tokens = j.usageMetadata?.totalTokenCount ?? 0;
  try {
    return { data: JSON.parse(text.replace(/^```(json)?\s*|\s*```$/g, "")) as T, ms: Date.now() - t0, tokens };
  } catch {
    console.error("[sahra] gemini returned non-JSON:", text.slice(0, 200));
    throw new LlmError("The AI returned an unreadable answer.");
  }
}
