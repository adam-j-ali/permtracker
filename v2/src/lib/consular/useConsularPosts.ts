"use client";

import { useEffect, useState } from "react";

/** One consulate as /consulates.json lists it: the post page's address segment and its name. */
export interface ListedPost {
  slug: string;
  name: string;
}

/**
 * The consulates the site's /consular-posts pages list (/consulates.json, the list the site search reads), by name.
 * `posts` is null while it loads; `failed` says the read didn't work, so a picker can say so and keep its value.
 */
export function useConsularPosts(): { posts: ListedPost[] | null; failed: boolean } {
  const [posts, setPosts] = useState<ListedPost[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    fetch("/consulates.json")
      .then(async (r) => {
        if (!r.ok) throw new Error(`consulates ${r.status}`);
        const list = (await r.json()) as Partial<ListedPost>[];
        const named = list.filter((p): p is ListedPost => !!p.slug && !!p.name).sort((a, b) => a.name.localeCompare(b.name));
        if (live) setPosts(named);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, []);
  return { posts, failed };
}

/** "new-delhi" as "New Delhi": a stored post's name before the list has loaded. */
export function postNameFromSlug(slug: string): string {
  return slug
    .split("-")
    .map((w) => (w ? w[0]!.toUpperCase() + w.slice(1) : w))
    .join(" ");
}
