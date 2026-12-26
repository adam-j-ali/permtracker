import { Fragment } from "react";

import { CopyButton } from "@/components/badges/BadgeCatalogue";
import { FoldCaret } from "@/components/data/Fold";
import { PhoneFold } from "@/components/ui/phone-fold";
import { EMBED_GROUP_LABEL, EMBED_SITE_DAILY_LIVE, EMBEDS, embedSnippet, type EmbedGroup } from "@/lib/embeds";
import { keepWhole } from "@/components/ui/keep-whole";
import { BAND_TITLE } from "@/lib/pageTitle";

/**
 * The embed gallery on /badges: every tool another site can frame, grouped,
 * each with its snippet and a copy button, and one live specimen at the top
 * (the lookup), because a frame is easier to judge seen than described.
 *
 * Server-rendered; only the copy buttons are client code. The snippets come
 * from `embedSnippet`, the same function the tests pin, so what a reader
 * copies is what the registry says.
 */

const GROUPS: EmbedGroup[] = ["lookup", "estimate", "calculator", "chart"];


export function EmbedGallery({ origin }: { origin: string }) {
  const lookup = EMBEDS.find((e) => e.slug === "case-status")!;
  return (
    <section id="embeds" className="mt-14 scroll-mt-24" aria-labelledby="embeds-h">
      <h2 id="embeds-h" className={BAND_TITLE}>
        Embed a whole tool
      </h2>{" "}
      <p className="mt-3 max-w-3xl text-lg leading-relaxed text-muted-foreground">
        Every calculator, estimate and chart on this site, and the case lookup, can sit on your page as a frame. It&apos;s
        the tool itself, so it shows the same figures as its page on the same day, with a link back.
      </p>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] [&>*]:min-w-0">
        {/* The frame's own width sets its height, by the same rule the snippet gives, so the box is never cut. */}
        <div className="border-border bg-card border [container-type:inline-size] max-sm:hidden">
          <iframe
            src={`/embed/${lookup.slug}`}
            title={lookup.title}
            loading="lazy"
            className="block w-full border-0"
            style={{ height: lookup.narrow ? `max(${lookup.height}px, calc(${lookup.narrow.at0}px - ${lookup.narrow.perVw}cqw))` : lookup.height }}
          />
        </div>{" "}
        <div className="self-center">
          <p className="font-heading text-xl font-bold">{keepWhole(lookup.title)}</p>{" "}
          <p className="mt-2 text-base leading-relaxed text-soft">
            {keepWhole(lookup.blurb)} It asks DOL live, up to {EMBED_SITE_DAILY_LIVE} lookups a day from each site. Past that, it
            answers from PERM Tracker&apos;s own record and says so under the answer.
          </p>{" "}
          <p className="mt-2 sm:hidden">
            <a href={`/embed/${lookup.slug}`} target="_blank" rel="noopener noreferrer" className="font-bold link inline-flex min-h-11 items-center">
              Open the live lookup frame
            </a>
          </p>{" "}
          <Snippet html={embedSnippet(lookup, origin)} />
        </div>
      </div>

      {GROUPS.map((g) => (
        <Fragment key={g}>
          {" "}
          <PhoneFold
            shutOn="both"
            className="mt-4 border-b-2 border-border [&>summary]:py-2"
            title={
              <h3 className="min-w-0 flex-1 font-heading text-xl font-bold">
                {`${EMBED_GROUP_LABEL[g]}: ${EMBEDS.filter((e) => e.group === g && e.slug !== lookup.slug).length} to embed`}
              </h3>
            }
          >
          <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 [&>*]:min-w-0">
            {EMBEDS.filter((e) => e.group === g && e.slug !== lookup.slug).map((e) => (
              <Fragment key={e.slug}>
                {" "}
                {/* Its own address (/badges#embed-<slug>), so a page that offers one box can point straight at its code. */}
                <li id={`embed-${e.slug}`} className="flex scroll-mt-24 flex-col bg-tint p-4 border-2 border-border">
                  <p className="font-heading text-base font-bold">{keepWhole(e.title)}</p>{" "}
                  <p className="mt-1 flex-1 text-sm leading-relaxed text-soft">{keepWhole(e.blurb)}</p>{" "}
                  <p className="mt-2 text-sm">
                    <a href={`/embed/${e.slug}`} target="_blank" rel="noopener noreferrer" className="font-bold link inline-flex min-h-11 items-center">
                      Preview the frame
                    </a>
                  </p>{" "}
                  <Snippet html={embedSnippet(e, origin)} />
                </li>
              </Fragment>
            ))}
          </ul>
          </PhoneFold>
        </Fragment>
      ))}

      <details className="group/fold mt-8 max-w-3xl border-t-2 border-border pt-4">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-heading text-lg font-bold marker:content-none [&::-webkit-details-marker]:hidden">
          <span className="inline-flex min-h-11 items-center">Sizing the frame, and what it sends</span>{" "}
          <FoldCaret />
        </summary>
        <div className="mt-3 space-y-3 text-base leading-relaxed text-soft">
          <p>
            A short tool&apos;s snippet opens at a height that fits its first view, on a phone and in an
            article&apos;s column. A long one, such as a filled-in example or a page of charts, opens as a window that
            scrolls. To fit any frame to its content, listen for the message the frame posts whenever its height
            changes:{" "}
            <code translate="no" className="font-mono text-sm">
              {"{ type: \"permtracker:embed-height\", slug, height }"}
            </code>
            .
          </p>{" "}
          <p>
            Links inside a frame open in a new tab. A frame is never indexed: its search listing belongs to the full
            tool.
          </p>
        </div>
      </details>
    </section>
  );
}

function Snippet({ html }: { html: string }) {
  return (
    <div className="mt-3 flex items-start gap-2">
      <pre
        role="region"
        aria-label="Embed code"
        tabIndex={0}
        className="min-w-0 flex-1 overflow-x-auto bg-tint p-2 text-sm border-2 border-border"
        translate="no"
      >
        <code>{html}</code>
      </pre>{" "}
      <CopyButton text={html} />
    </div>
  );
}
