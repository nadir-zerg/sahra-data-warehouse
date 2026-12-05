import { explain } from "@/lib/ask";
import { limited } from "@/lib/ratelimit";

export const maxDuration = 15;

/** The sentence over a result the chat already shows. The rows come back from the browser, capped, and are only phrased. */
export async function POST(req: Request) {
  if (limited(req, "explain", 40)) return Response.json({ error: "Too many questions. Wait a few minutes." }, { status: 429 });
  let body: { question?: unknown; rows?: unknown; cut?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }
  const question = typeof body.question === "string" ? body.question.trim().slice(0, 500) : "";
  const rows = Array.isArray(body.rows) ? body.rows.slice(0, 30).filter((r) => r && typeof r === "object") as Record<string, unknown>[] : null;
  if (!question || !rows || JSON.stringify(rows).length > 20_000) return Response.json({ error: "Bad request" }, { status: 400 });
  return Response.json(await explain(question, rows, body.cut === true));
}
