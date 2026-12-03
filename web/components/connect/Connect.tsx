"use client";
import { Check, Copy, Loader2, PlugZap, X } from "lucide-react";
import { useState } from "react";

function useCopy() {
  const [done, setDone] = useState(false);
  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setDone(true);
    setTimeout(() => setDone(false), 1500);
  };
  return { done, copy };
}

/** A read-only value with a copy button. */
export function CopyField({ value, big = false }: { value: string; big?: boolean }) {
  const { done, copy } = useCopy();
  return (
    <div className={`flex items-center gap-2 rounded-2xl border border-line bg-surface-2 ${big ? "p-2 pl-4" : "p-1.5 pl-3"}`}>
      <code className={`min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono ${big ? "text-[14px]" : "text-[12.5px]"} text-ink`}>{value}</code>
      <button
        type="button"
        onClick={() => copy(value)}
        className={`flex shrink-0 items-center gap-1.5 rounded-xl font-medium transition-colors ${big ? "bg-accent px-4 py-2.5 text-[14px] text-ink hover:bg-[#C99620]" : "bg-surface px-3 py-1.5 text-[12.5px] text-ink-2 hover:text-ink"}`}
        aria-label="Copy"
      >
        {done ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
        {done ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

/** A code block with a copy button. */
export function CopyBlock({ code }: { code: string }) {
  const { done, copy } = useCopy();
  return (
    <div className="relative">
      <pre className="overflow-x-auto rounded-2xl bg-[#0B2B26] p-4 pr-20 font-mono text-[12.5px] leading-relaxed text-[#E6EDEB]">{code}</pre>
      <button
        type="button"
        onClick={() => copy(code)}
        className="absolute right-2.5 top-2.5 flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[12px] text-[#E6EDEB] hover:bg-white/20"
      >
        {done ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
        {done ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

export type Guide = { id: string; name: string; steps: string[]; code?: string };

/** One tab per AI client, each with its own steps. */
export function ClientGuides({ guides }: { guides: Guide[] }) {
  const [on, setOn] = useState(guides[0].id);
  const g = guides.find((x) => x.id === on)!;
  return (
    <div>
      <div role="tablist" aria-label="AI client" className="flex flex-wrap gap-1.5">
        {guides.map((x) => (
          <button
            key={x.id}
            role="tab"
            type="button"
            aria-selected={x.id === on}
            onClick={() => setOn(x.id)}
            className={`rounded-full px-3.5 py-1.5 text-[13px] transition-colors ${x.id === on ? "bg-side font-medium text-white" : "bg-surface-2 text-ink-2 hover:text-ink"}`}
          >
            {x.name}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="mt-5 space-y-4">
        <ol className="space-y-2.5">
          {g.steps.map((s, i) => (
            <li key={i} className="flex gap-3 text-[14px] leading-relaxed">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent-soft text-[12px] font-semibold text-amber">{i + 1}</span>
              <span className="text-ink-2" dangerouslySetInnerHTML={{ __html: s }} />
            </li>
          ))}
        </ol>
        {g.code && <CopyBlock code={g.code} />}
      </div>
    </div>
  );
}

type Status = { state: "idle" | "busy" | "ok" | "fail"; text?: string };

/** Calls the server the way an MCP client does (initialize, then tools/list) and shows what it answered. */
export function TestConnection({ url }: { url: string }) {
  const [s, setS] = useState<Status>({ state: "idle" });
  const rpc = async (method: string, id: number, params: object = {}) => {
    const r = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    });
    const j = await r.json();
    if (!r.ok || j.error) throw new Error(j.error?.message ?? `HTTP ${r.status}`);
    return j.result;
  };
  const run = async () => {
    setS({ state: "busy" });
    const t0 = performance.now();
    try {
      const init = await rpc("initialize", 1, { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "sahra-connect-page", version: "1" } });
      const { tools } = await rpc("tools/list", 2);
      setS({ state: "ok", text: `Connected to ${init.serverInfo.name} · ${tools.length} tools ready · ${Math.round(performance.now() - t0)} ms` });
    } catch (e) {
      setS({ state: "fail", text: (e as Error).message });
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={run}
        disabled={s.state === "busy"}
        className="flex items-center gap-2 rounded-xl bg-side px-4 py-2.5 text-[14px] font-medium text-white hover:bg-side-2 disabled:opacity-60"
      >
        {s.state === "busy" ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <PlugZap size={16} aria-hidden />}
        Test the connection
      </button>
      {s.state === "ok" && <span className="flex items-center gap-1.5 text-[13.5px] text-good"><Check size={16} aria-hidden />{s.text}</span>}
      {s.state === "fail" && <span className="flex items-center gap-1.5 text-[13.5px] text-critical"><X size={16} aria-hidden />{s.text}</span>}
    </div>
  );
}
