"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { keepWhole } from "@/components/ui/keep-whole";
import { pushWithProgress } from "@/lib/navigationProgress";

const CONTROL =
  "w-full min-w-0 min-h-[44px] border-2 border-input bg-card px-3 text-base font-medium focus-visible:ring-2 focus-visible:ring-primary";

/** What the picker says and where it goes: the interview estimate unless a page asks for another part of the page. */
const ESTIMATE = {
  section: "interview",
  title: "When will my interview be scheduled?",
  intro: "Each consulate's page works it out from the month NVC accepted your documents and how fast that consulate has moved.",
  button: "Show my estimate",
};

/**
 * The way into "When will my interview be scheduled?" from the list of consulates: the estimate reads one post's own
 * updates, so it lives on each consulate's page (#interview), and this picks the page. The 221(g) page picks the same
 * way, for the report form (#share).
 */
export function InterviewPostPicker({
  posts,
  first,
  words = ESTIMATE,
  className,
}: {
  posts: readonly { slug: string; name: string }[];
  /** The consulate chosen to begin with; the first by name otherwise. */
  first?: string;
  words?: { section: string; title: string; intro: string; button: string };
  className?: string;
}) {
  const id = useId();
  const router = useRouter();
  const sorted = [...posts].sort((a, b) => a.name.localeCompare(b.name));
  const [slug, setSlug] = useState((sorted.find((p) => p.slug === first) ?? sorted[0])?.slug ?? "");
  if (sorted.length === 0) return null;
  return (
    <section id={words.section} aria-labelledby={`${id}-h`} className={className}>
      <h2 id={`${id}-h`} className="font-heading text-2xl font-bold sm:text-3xl">
        {keepWhole(words.title)}
      </h2>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
        {keepWhole(words.intro)}
      </p>{" "}
      <form
        className="mt-4 flex max-w-2xl flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          if (slug) pushWithProgress(router, `/consular-posts/${slug}#${words.section}`);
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
          {words.button}
        </Button>
      </form>
    </section>
  );
}
