import "server-only";
import { env } from "./env";

/** Minimal Gemini client (Google AI Studio, REST). JSON mode with a response schema. */

export type Turn = { role: "user" | "model"; text: string };
type Schema = Record<string, unknown>;

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";

/** Primary model. With low thinking it answers in about a second; its default thinking can take 40 s. */
export function model() {
  return env("GEMINI_MODEL", "gemini-3.5-flash")!;
}
/** Tried in order when a model is overloaded (503), rate-limited (429) or too slow. */
function chain() {
  const extra = env("GEMINI_FALLBACK_MODELS", "gemini-3.5-flash-lite,gemini-3-flash-preview")!;
  return [...new Set([model(), ...extra.split(",").map((m) => m.trim()).filter(Boolean)])];
}
/** A model that just failed is skipped for a while, so the next question does not wait on it again. */
const coolUntil = new Map<string, number>();
const COOL_MS = 120_000;

export class LlmError extends Error {}

/** Errors worth one more try on the fallback model. */
class Retryable extends LlmError {}

async function call(m: string, key: string, system: string, turns: Turn[], schema: Schema, temperature: number, timeoutMs: number) {
  const generationConfig: Record<string, unknown> = { temperature, responseMimeType: "application/json", responseSchema: schema };
  // Gemini 3 models think before answering; for writing one query, low thinking is fast and enough
  if (/^gemini-[3-9]/.test(m)) generationConfig.thinkingConfig = { thinkingLevel: "low" };
  let res: Response;
  try {
    res = await fetch(`${BASE}/${m}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: turns.map((t) => ({ role: t.role, parts: [{ text: t.text }] })),
        generationConfig,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) throw new Retryable("The AI took too long to answer.");
    throw new Retryable("Could not reach the AI service.");
  }
  if (!res.ok) {
    const body = await res.text();
    console.error("[sahra] gemini", m, res.status, body.slice(0, 300));
    if (res.status === 429) throw new Retryable("The AI quota is used up for now. Try again in a minute.");
    if (res.status >= 500) throw new Retryable("The AI service is busy right now. Try again in a moment.");
    throw new LlmError(`The AI service answered ${res.status}.`);
  }
  return res.json();
}

export async function geminiJson<T>(system: string, turns: Turn[], schema: Schema, temperature = 0): Promise<{ data: T; ms: number; tokens: number; model: string }> {
  const key = env("GEMINI_API_KEY");
  if (!key) throw new LlmError("GEMINI_API_KEY is not set");
  const t0 = Date.now();
  const all = chain();
  const ready = all.filter((m) => (coolUntil.get(m) ?? 0) < Date.now());
  const order = ready.length ? ready : all;
  let used = order[0];
  let j;
  for (let i = 0; ; i++) {
    used = order[i];
    const t1 = Date.now();
    try {
      j = await call(used, key, system, turns, schema, temperature, i === order.length - 1 ? 20_000 : 12_000);
      console.log(`[sahra] gemini ${used} ok ${Date.now() - t1} ms, ${j.usageMetadata?.promptTokenCount ?? "?"} prompt tokens`);
      break;
    } catch (e) {
      console.log(`[sahra] gemini ${used} failed after ${Date.now() - t1} ms: ${e instanceof Error ? e.message : e}`);
      if (!(e instanceof Retryable) || i === order.length - 1) throw e;
      coolUntil.set(used, Date.now() + COOL_MS);
    }
  }
  const text: string = (j.candidates?.[0]?.content?.parts ?? []).filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text ?? "").join("");
  const tokens = j.usageMetadata?.totalTokenCount ?? 0;
  try {
    return { data: JSON.parse(text.replace(/^```(json)?\s*|\s*```$/g, "")) as T, ms: Date.now() - t0, tokens, model: used };
  } catch {
    console.error("[sahra] gemini returned non-JSON:", text.slice(0, 200));
    throw new LlmError("The AI returned an unreadable answer.");
  }
}
