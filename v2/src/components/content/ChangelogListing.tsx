"use client";

import * as React from "react";

import { SelectInput } from "@/components/forms/SelectInput";
import { DidYouMean } from "@/components/search/DidYouMean";
import { ListPages } from "@/components/ui/list-pages";
import { useQueryParam } from "@/components/ui/pagination";
import { SORTS, sortOf, sortPosts } from "@/lib/content/listing";
import { hasEveryWord, rankFuzzy } from "@/lib/fuzzy";
import type { PostSummary } from "@/lib/content/types";
import ChangelogTimeline from "./ChangelogTimeline";
import ContentSearch from "./ContentSearch";

/** The changelog's kinds of change, in the order the timeline's chips use them. */
const KINDS = ["Release", "Feature", "Correction"] as const;

/** The changelog's own sorts: a topic order means nothing for release notes. */
const CHANGELOG_SORTS = SORTS.filter((s) => s.id !== "topic" && s.id !== "shortest");

/**
 * The changelog with a search box, a filter by kind of change and a sort beside it (owner, Nov 2 2026), the
 * kind and the sort in the address. The rows are ChangelogTimeline's, newest first unless sorted otherwise.
 */
export default function ChangelogListing({ posts, above }: { posts: PostSummary[]; /** The entry drawn big above the list, left out of it until a reader searches, filters or sorts. */ above?: string }) {
  const [search, setSearch] = React.useState("");
  const [kindParam, setQuery] = useQueryParam("kind");
  const [sortParam] = useQueryParam("sort");
  const kind = (KINDS as readonly string[]).includes(kindParam) ? kindParam : "";
  const sort = sortOf(sortParam, "newest");

  const asked = Boolean(search.trim() || kind || sort !== "newest");
  const inKind = posts.filter((p) => (!kind || p.meta.category === kind) && (asked || p.slug !== above));
  const shown = sortPosts(
    inKind.filter((p) => hasEveryWord(search, [p.meta.title, p.meta.description])),
    sort,
  );
  // Nothing holds the words: the closest entries by title and description, so a misspelt search still lands.
  const near =
    shown.length === 0 && search.trim().length >= 3
      ? rankFuzzy(search, inKind, (p) => [p.meta.title, p.meta.description], { limit: 3 }).map((r) => ({
          label: r.item.meta.title,
          href: `/changelog/${r.item.slug}`,
        }))
      : [];

  return (
    <div className="space-y-8">
      <div className="grid max-w-3xl grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-[minmax(0,1fr)_11rem_11rem] sm:items-end [&>*]:min-w-0">
        <div className="col-span-2 sm:col-span-1">
          <ContentSearch
            value={search}
            onChange={(value) => {
              setSearch(value);
              setQuery({ page: null });
            }}
            placeholder="Search the updates..."
          />
        </div>{" "}
        <label className="flex flex-col gap-1 text-sm font-semibold max-[359px]:col-span-2">
          Kind
          <SelectInput
            value={kind}
            onChange={(e) => setQuery({ kind: e.target.value || null, page: null })}
            options={[{ value: "", label: "Every change" }, ...KINDS.map((k) => ({ value: k, label: `${k}s` }))]}
          />
        </label>{" "}
        <label className="flex flex-col gap-1 text-sm font-semibold max-[359px]:col-span-2">
          Sort
          <SelectInput
            value={sort}
            onChange={(e) => setQuery({ sort: e.target.value === "newest" ? null : e.target.value, page: null })}
            options={CHANGELOG_SORTS.map((o) => ({ value: o.id, label: o.label }))}
          />
        </label>
      </div>
      {shown.length ? (
        <div>
          <ChangelogTimeline posts={shown} id="changelog-entries" />{" "}
          <ListPages listId="changelog-entries" total={shown.length} perPage={10} noun="changes" />
        </div>
      ) : (
        <div className="space-y-5 py-10">
          <p className="text-base text-soft">
            {search.trim() ? <>Nothing in the changelog matches &ldquo;{search}&rdquo;.</> : <>No {kind.toLowerCase()}s yet.</>}
          </p>{" "}
          <DidYouMean label="The closest entries" suggestions={near} />
        </div>
      )}
    </div>
  );
}
