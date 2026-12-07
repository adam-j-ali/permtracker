"use client";

import * as React from "react";

import { FormField } from "@/components/forms/FormField";
import { GREEN_CARD_FIELD_LABELS } from "@/lib/perm";
import { cn } from "@/lib/utils";

import { SELECT_CLASS } from "./caseFieldRenderers";

/** One consulate as /consulates.json lists it: the post page's address segment and its name. */
interface ListedPost {
  slug: string;
  name: string;
}

/**
 * The consulate a consular case is at, picked from the posts the site's /consular-posts pages list (/consulates.json,
 * the list the site search reads), stored as the post page's address segment. A post the list no longer holds stays
 * on show as the case keeps it. A failed read says so and keeps the stored choice.
 */
export function ConsularPostField({
  value,
  error,
  onChange,
}: {
  value: string | undefined;
  error?: string;
  onChange: (value: string | undefined) => void;
}) {
  const [posts, setPosts] = React.useState<ListedPost[] | null>(null);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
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

  // The stored choice stays on show while the list loads, if it fails, or if the list no longer holds it.
  const kept = value && !posts?.some((p) => p.slug === value) ? value : null;
  const hint = failed
    ? "The list of consulates couldn't be read just now. Try again in a minute."
    : "Where the interview is, from the consulates State lists (optional)";

  return (
    <FormField label={GREEN_CARD_FIELD_LABELS.consularPost} name="consularPost" error={error} hint={hint}>
      <select
        id="consularPost"
        name="consularPost"
        value={value || ""}
        onChange={(e) => onChange(e.target.value || undefined)}
        className={cn(SELECT_CLASS, error && "border-destructive")}
        aria-invalid={!!error}
        aria-busy={posts === null && !failed}
      >
        <option value="">Not set</option>
        {kept ? <option value={kept}>{kept}</option> : null}
        {(posts ?? []).map((p) => (
          <option key={p.slug} value={p.slug}>
            {p.name}
          </option>
        ))}
      </select>
    </FormField>
  );
}
