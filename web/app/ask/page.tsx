import { KeyRound, Plug, Sparkles } from "lucide-react";
import { Hi, PageHeader } from "@/components/layout/Page";
import { T } from "@/components/i18n/Lang";
import { AskChat } from "@/components/ask/AskChat";
import { env } from "@/lib/env";

export const metadata = { title: "Ask Sahra" };

export default function AskPage() {
  const ready = Boolean(env("GEMINI_API_KEY"));
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <PageHeader eyebrow="Ask Sahra · AI over the semantic layer" icon={Sparkles} title="Ask Sahra"
        lead={<T v={{ h: <Hi><T>Get the number, the chart and the SQL.</T></Hi> }}>{"Ask the warehouse a question. {h} The assistant sees only the marts and the measure rules, writes one read-only query, and a guard checks it first."}</T>}
        actions={[{ href: "/connect", label: "Use your own AI", icon: Plug }]} />
      {!ready && (
        <div className="flex gap-3 rounded-[20px] bg-accent-soft px-5 py-4 text-[14px] leading-relaxed">
          <KeyRound size={18} className="mt-0.5 shrink-0 text-amber" aria-hidden />
          <p>
            <span className="font-medium"><T>The assistant is not switched on yet.</T></span>{" "}
            <span className="text-ink-2">The server has no <span className="font-mono"><T>GEMINI_API_KEY</T></span>. Every other page works without it.</span>
          </p>
        </div>
      )}
      <AskChat />
    </div>
  );
}
