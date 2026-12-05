import "server-only";
import { env } from "./env";

/** Minimal Gemini client (Google AI Studio, REST). JSON mode with a response schema. */

export type Turn = { role: "user" | "model"; text: string };
type Schema = Record<string, unknown>;

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";

/** Primary model. Measured on the real planner prompt (Dec 2026): gemini-3.5-flash-lite answers in 1-3 s with correct SQL once the
 *  schema puts sql before title, but returns 503 at busy times; gemini-3.5-flash is slower and sometimes hangs;
 *  gemini-3-flash-preview writes good SQL but the free tier allows only 20 requests a day, so it comes last. */
export function model() {
  return env("GEMINI_MODEL", "gemini-3.5-flash-lite")!;
}
/** The models of the hedge, in launch order. */
function chain() {
  const extra = env("GEMINI_FALLBACK_MODELS", "gemini-3.5-flash,gemini-3-flash-preview")!;
  return [...new Set([model(), ...extra.split(",").map((m) => m.trim()).filter(Boolean)])];
}

export class LlmError extends Error {}

/** Errors worth another try on another request. */
class Retryable extends LlmError {}

async function call(m: string, key: string, system: string, turns: Turn[], schema: Schema, temperature: number, signal: AbortSignal) {
  const generationConfig: Record<string, unknown> = { temperature, responseMimeType: "application/json", responseSchema: schema };
  // Gemini 3 models think before answering. Minimal is enough for the light models; 3.5-flash with minimal often skips the SQL.
  if (/^gemini-[3-9]/.test(m)) generationConfig.thinkingConfig = { thinkingLevel: m === "gemini-3.5-flash" ? "low" : "minimal" };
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
      signal,
    });
  } catch (e) {
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) throw new Retryable("The AI took too long to answer.");
    throw new Retryable("Could not reach the AI service.");
  }
  if (!res.ok) {
    const body = await res.text();
    console.error("[sahra] gemini", m, res.status, body.slice(0, 200));
    if (res.status === 429) throw new Retryable("The AI quota is used up for now. Try again in a minute.");
    if (res.status >= 500) throw new Retryable("The AI service is busy right now. Try again in a moment.");
    throw new LlmError(`The AI service answered ${res.status}.`);
  }
  const j = await res.json();
  const text: string = (j.candidates?.[0]?.content?.parts ?? []).filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text ?? "").join("");
  try {
    return { data: JSON.parse(text.replace(/^```(json)?\s*|\s*```$/g, "")), tokens: j.usageMetadata?.totalTokenCount ?? 0 };
  } catch {
    console.error("[sahra] gemini returned non-JSON:", text.slice(0, 200));
    throw new Retryable("The AI returned an unreadable answer.");
  }
}

type Options = {
  /** the launch plan: which model starts when (ms after the start). A failed request starts the next one at once. */
  plan?: { model: string; at: number }[];
  /** give up after this long */
  deadlineMs?: number;
  /** a reply that parses but is unusable (for example a plan without SQL) counts as a failure; return the reason */
  check?: (data: unknown) => string | null;
};

/** Default hedge: the primary at once, a second primary request at 3 s (Gemini latency varies a lot from one request to the next),
 *  the second model at 5 s, the scarce third at 10 s. A failed request starts the next one at once.
 *  The first good reply wins and the others are cancelled. */
function defaultPlan() {
  const [a, b, c] = chain();
  return hedge([a, 0], [a, 3_000], [b, 5_000], [c, 10_000]);
}

export function hedge(...steps: [string | undefined, number][]) {
  return steps.filter(([m]) => m).map(([m, at]) => ({ model: m!, at }));
}
export function models() {
  return chain();
}

export async function geminiJson<T>(system: string, turns: Turn[], schema: Schema, temperature = 0, opts: Options = {}): Promise<{ data: T; ms: number; tokens: number; model: string }> {
  const key = env("GEMINI_API_KEY");
  if (!key) throw new LlmError("GEMINI_API_KEY is not set");
  const plan = opts.plan ?? defaultPlan();
  const deadline = opts.deadlineMs ?? 25_000;
  const t0 = Date.now();
  const stop = new AbortController();

  return new Promise((resolve, reject) => {
    let launched = 0;
    let running = 0;
    let done = false;
    let lastError: Error = new LlmError("The AI took too long to answer.");
    const timers: ReturnType<typeof setTimeout>[] = [];

    const finish = (fn: () => void) => {
      if (done) return;
      done = true;
      timers.forEach(clearTimeout);
      stop.abort();
      fn();
    };
    const launch = () => {
      if (done || launched >= plan.length) return;
      const { model: m } = plan[launched++];
      running++;
      const t1 = Date.now();
      const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(Math.max(1_000, deadline - (t1 - t0)))]);
      call(m, key, system, turns, schema, temperature, signal)
        .then(({ data, tokens }) => {
          const bad = opts.check?.(data) ?? null;
          if (bad) throw new Retryable(bad);
          if (!done) console.log(`[sahra] gemini ${m} ok ${Date.now() - t1} ms (request ${launched} of the hedge)`);
          finish(() => resolve({ data: data as T, ms: Date.now() - t0, tokens, model: m }));
        })
        .catch((e: Error) => {
          running--;
          if (done) return;
          console.log(`[sahra] gemini ${m} failed after ${Date.now() - t1} ms: ${e.message}`);
          lastError = e;
          if (!(e instanceof Retryable)) return finish(() => reject(e));
          if (launched < plan.length) launch(); // do not wait for the next slot
          else if (running === 0) finish(() => reject(lastError));
        });
    };
    plan.forEach((p, i) => timers.push(setTimeout(() => { if (launched <= i) launch(); }, p.at)));
    timers.push(setTimeout(() => finish(() => reject(lastError)), deadline));
  });
}
