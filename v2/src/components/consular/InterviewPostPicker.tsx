"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { pushWithProgress } from "@/lib/navigationProgress";

const CONTROL =
  "w-full min-w-0 min-h-[44px] border-2 border-input bg-card px-3 text-base font-medium focus-visible:ring-2 focus-visible:ring-primary";

/**
 * The way into "When will my interview be scheduled?" from the list of consulates: the estimate reads one post's own
 * updates, so it lives on each consulate's page (#interview), and this picks the page.
 */
export function InterviewPostPicker({ posts, className }: { posts: readonly { slug: string; name: string }[]; className?: string }) {
  const id = useId();
  const router = useRouter();
  const sorted = [...posts].sort((a, b) => a.name.localeCompare(b.name));
  const [slug, setSlug] = useState(sorted[0]?.slug ?? "");
  if (sorted.length === 0) return null;
  return (
    <section id="interview" aria-labelledby={`${id}-h`} className={className}>
      <h2 id={`${id}-h`} className="font-heading text-2xl font-bold sm:text-3xl">
        When will my interview be scheduled?
      </h2>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
        Each consulate&apos;s page works it out from the month NVC accepted your documents and how fast that consulate
        has moved.
      </p>{" "}
      <form
        className="mt-4 flex max-w-2xl flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          if (slug) pushWithProgress(router, `/consular-posts/${slug}#interview`);
        }}
      >
        <label className="block min-w-0 flex-1">
          <span className="mb-1 block text-sm font-bold">Your post (US embassy or consulate)</span>{" "}
          <select value={slug} onChange={(e) => setSlug(e.target.value)} className={CONTROL}>
            {sorted.map((p) => (
              <option key={p.slug} value={p.slug}>
                {p.name}
              </option>
            ))}
          </select>
        </label>{" "}
        <Button type="submit" className="min-h-[44px]">
          Show my estimate
        </Button>
      </form>
    </section>
  );
}
