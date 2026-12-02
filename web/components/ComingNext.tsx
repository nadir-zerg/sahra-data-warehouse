import Link from "next/link";

export function ComingNext({ title, description }: { title: string; description: string }) {
  return (
    <div className="card mx-auto mt-10 max-w-xl p-8 text-center">
      <h1 className="text-[24px] font-medium">{title}</h1>
      <p className="mt-3 text-[14px] leading-relaxed text-ink-2">{description}</p>
      <p className="mt-6 text-[13px] text-ink-3">This page is being built next.</p>
      <Link href="/" className="mt-6 inline-block text-[13px] text-amber hover:underline">Back to the overview</Link>
    </div>
  );
}
