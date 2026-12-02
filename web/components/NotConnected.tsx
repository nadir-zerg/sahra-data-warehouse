import type { ReactNode } from "react";
import { unstable_rethrow } from "next/navigation";
import { DatabaseZap } from "lucide-react";

/** Shown instead of a page when the warehouse cannot be reached (for example before DATABASE_URL is set). */
export function NotConnected() {
  return (
    <div className="card mx-auto mt-10 max-w-xl p-6 sm:p-8">
      <DatabaseZap size={26} className="text-amber" aria-hidden />
      <h1 className="mt-4 text-[22px] font-medium">The warehouse is not connected yet</h1>
      <p className="mt-2 text-[14px] leading-relaxed text-ink-2">
        This page reads live from the Sahra PostgreSQL warehouse, and the server could not reach it. Set <span className="font-mono text-ink">DATABASE_URL</span>{" "}
        in the hosting settings to a database loaded with the warehouse, then redeploy.
      </p>
    </div>
  );
}

/** Wraps a page so a missing or unreachable database shows a notice instead of failing the build or the request. */
export function withWarehouse(Page: () => Promise<ReactNode>) {
  return async function Guarded() {
    try {
      return await Page();
    } catch (e) {
      // Next.js signals (redirects, not-found, prerender bail-outs) must pass through; real errors stop here
      unstable_rethrow(e);
      console.error("[sahra] warehouse unavailable:", e instanceof Error ? e.message : e);
      return <NotConnected />;
    }
  };
}
