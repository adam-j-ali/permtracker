"use client";

import { useEffect, useState } from "react";

/** One consulate as /consulates.json lists it: the post page's address segment and its name. */
export interface ListedPost {
  slug: string;
  name: string;
  /** Set on a consulate that issues no immigrant visas. */
  work?: boolean;
}

/**
 * The consulates that issue immigrant visas, by name, from the list the site search reads (/consulates.json).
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
        const named = list.filter((p): p is ListedPost => !!p.slug && !!p.name && !p.work).sort((a, b) => a.name.localeCompare(b.name));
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

/** A stored post's name before the list has loaded (one rule, shared with the server's pages). */
export { postNameFromSlug } from "./postName";
