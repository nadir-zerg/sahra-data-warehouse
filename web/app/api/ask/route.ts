import { ask, type HistoryItem } from "@/lib/ask";
import { LlmError } from "@/lib/llm";

export const maxDuration = 60;

// a light per-instance limit so a public link cannot burn the AI quota
const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 30;
}

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (limited(ip)) return Response.json({ error: "Too many questions. Wait a few minutes." }, { status: 429 });

  let body: { question?: unknown; history?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }
  const question = typeof body.question === "string" ? body.question.trim() : "";
  if (!question || question.length > 500) return Response.json({ error: "Ask a question of up to 500 characters." }, { status: 400 });
  const history: HistoryItem[] = Array.isArray(body.history)
    ? body.history.slice(-4).flatMap((h) => {
        const x = h as Record<string, unknown>;
        return typeof x.q === "string" && typeof x.answer === "string"
          ? [{ q: x.q.slice(0, 500), answer: x.answer.slice(0, 1000), sql: typeof x.sql === "string" ? x.sql.slice(0, 4000) : undefined }]
          : [];
      })
    : [];

  try {
    return Response.json(await ask(question, history));
  } catch (e) {
    if (e instanceof LlmError) return Response.json({ error: e.message }, { status: 502 });
    console.error("[sahra] ask failed:", e);
    return Response.json({ error: "Something went wrong while answering." }, { status: 500 });
  }
}
