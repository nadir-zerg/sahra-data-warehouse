import { KeyRound } from "lucide-react";
import { AskChat } from "@/components/ask/AskChat";
import { env } from "@/lib/env";

export const metadata = { title: "Ask Sahra" };

export default function AskPage() {
  const ready = Boolean(env("GEMINI_API_KEY"));
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <header className="rise">
        <p className="text-[13px] text-ink-2">Ask Sahra · AI over the semantic layer</p>
        <h1 className="mt-3 text-[28px] font-normal leading-[1.15] tracking-[-0.015em] sm:text-[36px]">
          Ask the warehouse a question. <span className="font-semibold text-amber">Get the number, the chart and the SQL.</span>
        </h1>
        <p className="mt-3 max-w-2xl text-[14.5px] leading-relaxed text-ink-2">
          The assistant only sees a description of the marts and the measure rules, writes one read-only query, and
          explains the result. A guard checks every query first, so a non-additive measure like distinct viewers is never summed.
        </p>
      </header>
      {!ready && (
        <div className="flex gap-3 rounded-[20px] bg-accent-soft px-5 py-4 text-[14px] leading-relaxed">
          <KeyRound size={18} className="mt-0.5 shrink-0 text-amber" aria-hidden />
          <p>
            <span className="font-medium">The assistant is not switched on yet.</span>{" "}
            <span className="text-ink-2">The server has no <span className="font-mono">GEMINI_API_KEY</span>. Every other page works without it.</span>
          </p>
        </div>
      )}
      <AskChat />
    </div>
  );
}
