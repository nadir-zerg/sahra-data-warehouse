import { AskChat } from "@/components/ask/AskChat";

export const metadata = { title: "Ask Sahra" };

export default function AskPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <header className="rise">
        <p className="text-[13px] text-ink-2">Ask Sahra · AI over the semantic layer</p>
        <h1 className="mt-3 text-[30px] font-light leading-[1.15] tracking-[-0.01em] sm:text-[38px]">
          Ask the warehouse a question. <span className="font-medium text-amber">Get the number, the chart and the SQL.</span>
        </h1>
        <p className="mt-3 max-w-2xl text-[14.5px] leading-relaxed text-ink-2">
          The assistant only sees a description of the marts and the measure rules, writes one read-only query, and
          explains the result. A guard checks every query first, so a non-additive measure like distinct viewers is never summed.
        </p>
      </header>
      <AskChat />
    </div>
  );
}
