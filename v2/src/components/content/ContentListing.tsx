"use client";

/**
 * ContentListing
 *
 * The guides and blog listings: one section per topic (lib/content/topics.ts),
 * in the topics' order, with a row of topic buttons that narrows the page to
 * one topic and a search box that narrows by words. Both keep the sections,
 * so a card title is always an <h3> under its topic's <h2>. Each section's heading
 * row carries the topic's small drawing, decorative beside the heading that names it.
 *
 * Beside the search, a "For" filter (everyone, people waiting on a case, attorneys and HR) and a sort
 * (lib/content/listing.ts), both in the address. Sorted any way but by topic, the articles are one list
 * under one heading that says how it's sorted.
 */

import * as React from "react";
import { Fragment } from "react";
import type { ContentType, PostSummary } from "@/lib/content/types";
import { topicsFor, type Topic } from "@/lib/content/topics";
import { hasEveryWord, rankFuzzy } from "@/lib/fuzzy";
import ContentGrid from "./ContentGrid";
import ContentSearch from "./ContentSearch";
import { choiceVariants } from "@/components/ui/choice";
import { BoldPicture } from "@/components/ui/bold-picture";
import { clampPage, Pagination, usePageParam, usePerPage, useQueryParam } from "@/components/ui/pagination";
import { SelectInput } from "@/components/forms/SelectInput";
import { AUDIENCES, SORTS, audienceOf, forAudience, sortOf, sortPosts, sortedHeading } from "@/lib/content/listing";
import { keepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";

/** Articles a page (the owner's call, Oct 21 2026). */
export const PER_PAGE = 12;
/** A phone shows one card a row, each a picture and its words: six is about three screens. */
export const PHONE_PER_PAGE = 6;
export const PER_PAGE_CHOICES = [6, 12, 24, 48] as const;

interface ContentListingProps {
  posts: PostSummary[];
  type: ContentType;
}

export default function ContentListing({ posts, type }: ContentListingProps) {
  const topics = topicsFor(type);
  const [search, setSearchRaw] = React.useState("");
  // The topic and the page live in the address (?topic=queue&page=2), so a link can open one topic's articles.
  const [topicParam, setQuery] = useQueryParam("topic");
  const active = topics.some((t) => t.id === topicParam) ? topicParam : null;
  const [sortParam] = useQueryParam("sort");
  const [forParam] = useQueryParam("for");
  const sort = sortOf(sortParam, "topic");
  const audience = audienceOf(forParam);
  const noun = type === "blog" ? "posts" : "guides";
  const [pageParam, setPage] = usePageParam();
  const top = React.useRef<HTMLDivElement>(null);
  // A new search or topic starts again at the first page.
  const setSearch = (value: string) => {
    setSearchRaw(value);
    if (pageParam !== 1) setPage(1);
  };
  const setActive = (value: string | null) => setQuery({ topic: value, page: null });

  // Words first; when no article holds them, the closest articles by title,
  // tags and description, so a misspelt search still lands somewhere.
  const { matches, closest } = React.useMemo(() => {
    const pool = sortPosts(forAudience(posts, audience), sort);
    if (!search) return { matches: pool, closest: false };
    const exact = pool.filter((p) => hasEveryWord(search, [p.meta.title, p.meta.description, ...p.meta.tags]));
    if (exact.length > 0 || search.trim().length < 3) return { matches: exact, closest: false };
    const near = rankFuzzy(search, pool, (p) => [p.meta.title, ...p.meta.tags, p.meta.description], {
      limit: 12,
    }).map((r) => r.item);
    return { matches: near, closest: near.length > 0 };
  }, [posts, search, audience, sort]);

  // Every matching article in reading order (topic by topic, or as sorted), then the page's twelve.
  const byTopic = sort === "topic";
  const ordered = byTopic
    ? topics.filter((t) => !active || t.id === active).flatMap((t) => matches.filter((p) => p.meta.category === t.id))
    : matches.filter((p) => !active || p.meta.category === active);
  const shown = ordered.length;
  const per = usePerPage({ wide: PER_PAGE, narrow: PHONE_PER_PAGE, options: PER_PAGE_CHOICES });
  const pageCount = Math.max(1, Math.ceil(shown / per.per));
  const page = clampPage(pageParam, pageCount);
  // Every matching article stays in the page, so each keeps its link from this list (Google follows links, not the
  // page buttons); the ones off the current page are hidden. Measured live Oct 22 2026: cut to twelve, /guides linked
  // 29 of 86 guides and /blog 15 of 27.
  const pageStart = (page - 1) * per.per;
  const onPage = new Set(ordered.slice(pageStart, pageStart + per.per).map((p) => p.slug));
  // Before the screen is known the server draws the wide page; a phone's extra cards are hidden from the first paint.
  const phoneHidden = new Set(
    ordered.slice(pageStart, pageStart + per.per).flatMap((p, i) => (per.narrowHidden(pageStart === 0 ? i : 0) ? [p.slug] : [])),
  );
  const sections = byTopic
    ? topics
        .filter((t) => !active || t.id === active)
        .map((t) => {
          const list = matches.filter((p) => p.meta.category === t.id);
          return { topic: t, posts: list, here: list.some((p) => onPage.has(p.slug)) };
        })
        .filter((s) => s.posts.length > 0)
    : [];
  const audiencePosts = forAudience(posts, audience);
  const counts = new Map(topics.map((t) => [t.id, audiencePosts.filter((p) => p.meta.category === t.id).length]));

  return (
    <div ref={top} id="articles" className="scroll-mt-28 space-y-10">
      {/* The search first, then the topics: on a phone or a tablet the topics are this list's own picture tiles, and the
          stacked cards above the listing (TopicStack) stay with a computer's screen. */}
      <div className="flex flex-col gap-4 lg:flex-row-reverse lg:items-start lg:justify-between">
        <div className="grid w-full shrink-0 grid-cols-2 gap-x-3 gap-y-2 lg:w-[24rem] [&>*]:min-w-0">
          <div className="col-span-2">
            <ContentSearch value={search} onChange={setSearch} />
          </div>{" "}
          <label className="flex flex-col gap-1 text-sm font-semibold">
            For
            <SelectInput
              value={audience}
              onChange={(e) => setQuery({ for: e.target.value || null, page: null })}
              options={AUDIENCES.map((a) => ({ value: a.id, label: a.label }))}
            />
          </label>{" "}
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Sort
            <SelectInput
              value={sort}
              onChange={(e) => setQuery({ sort: e.target.value === "topic" ? null : e.target.value, page: null })}
              options={SORTS.map((o) => ({ value: o.id, label: o.label }))}
            />
          </label>
        </div>{" "}
        <div role="group" aria-label="Topics" className="flex flex-wrap gap-2 max-lg:grid max-lg:grid-cols-2 sm:max-lg:grid-cols-4 max-lg:[&>*]:min-w-0">
          <TopicButton pressed={active === null} onClick={() => setActive(null)} label="All topics" count={audiencePosts.length} />{" "}
          {topics.map((t) => (
            <Fragment key={t.id}>
              {" "}
              <TopicButton
                pressed={active === t.id}
                onClick={() => setActive(active === t.id ? null : t.id)}
                label={t.label}
                picture={t.picture}
                count={counts.get(t.id) ?? 0}
              />
            </Fragment>
          ))}
        </div>
      </div>

      {closest ? (
        <p role="status" className="border-l-4 border-primary bg-tint px-4 py-3 text-base">
          No article holds &ldquo;{search}&rdquo; exactly. These are the closest.
        </p>
      ) : null}

      {!byTopic && shown > 0 ? (
        <section aria-labelledby="sorted-h">
          <h2 id="sorted-h" className="mb-5 border-b-2 border-border pb-3 font-heading text-2xl font-bold sm:text-3xl">
            {sortedHeading(shown, noun, sort)}
          </h2>
          <ContentGrid posts={ordered} headingLevel={3} shown={onPage} phoneHidden={phoneHidden} priorityFirst />
        </section>
      ) : null}

      {sections.map(({ topic, posts: list, here }, i) => (
        <section key={topic.id} id={topic.id} aria-labelledby={`${topic.id}-h`} hidden={!here}>
          <div className="mb-5 flex items-center gap-3 border-b-2 border-border pb-3 sm:gap-4">
            <BoldPicture name={topic.picture} framed className="w-24 shrink-0 sm:w-32" />{" "}
            <div className="min-w-0">
              <h2 id={`${topic.id}-h`} className="font-heading text-2xl font-bold sm:text-3xl">
                {keepWhole(topic.label)}
              </h2>{" "}
              <p className="mt-1 text-base text-soft">{keepWhole(topic.blurb)}</p>
            </div>
          </div>
          <ContentGrid posts={list} headingLevel={3} shown={onPage} phoneHidden={phoneHidden} priorityFirst={here && i === sections.findIndex((s) => s.here)} />
        </section>
      ))}

      {shown === 0 ? (
        <p className="py-16 text-center text-base text-soft">
          {search ? <>Nothing matches &ldquo;{search}&rdquo;. Try a shorter word, or show all topics.</> : <>No {noun} here yet. Try another topic, or everyone.</>}
        </p>
      ) : (
        <Pagination
          page={page}
          pageCount={pageCount}
          onPage={setPage}
          total={shown}
          perPage={per.per}
          per={per}
          noun={search ? (closest ? `close to "${search}"` : `matching "${search}"`) : noun}
          label={type === "blog" ? "Pages of posts" : "Pages of guides"}
          scrollTo={top}
          className="border-t-2 border-border pt-8"
        />
      )}
    </div>
  );
}

function TopicButton({ pressed, onClick, label, count, picture }: { pressed: boolean; onClick: () => void; label: string; count: number; picture?: Topic["picture"] }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(choiceVariants({ on: pressed }), "max-lg:flex max-lg:items-center max-lg:justify-start max-lg:gap-2 max-lg:px-2 max-lg:py-1.5 max-lg:text-left", !picture && "max-lg:col-span-full max-lg:px-4")}
    >
      {picture ? <BoldPicture name={picture} className="w-12 shrink-0 lg:hidden" /> : null}{" "}
      <span className="min-w-0">
        {keepWhole(label)}{" "}
        {/* On the pressed (lime) button the count takes the button's ink: grey on lime read 3.03:1. */}
        <span className={pressed ? "text-sm" : "text-sm text-muted-foreground"}>{count}</span>
      </span>
    </button>
  );
}
