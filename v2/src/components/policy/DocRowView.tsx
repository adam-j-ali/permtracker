"use client";

import { billNumber } from "@convex/lib/billNumber";
import Link from "next/link";

import { SiteImage } from "@/components/ui/site-image";
import { ANNOUNCEMENT_TYPES, BILL_TYPE, COURT_TYPE, commentWindow, DECISION_TYPES, type FeedDoc } from "@/lib/policyFeed";
import { POLICY_SHOTS } from "@/lib/policyShots";
import type { CommentCount } from "@/lib/db/policyComments";
import type { PolicyNotice } from "@/lib/db/policyNotices";

import { badgeFill, commentsLine, dateLine, readOn, typeLabel } from "./docText";
import { dayLabel } from "./format";
import { keepWhole } from "@/components/ui/keep-whole";

/**
 * One document, collapsed to what a reader decides on: the stage, the day,
 * the title and the one date that matters (when a rule takes effect, or
 * when comments close). The Register's abstract opens on demand, whole, with
 * its DATES paragraph verbatim, the citation, the links, and the first page
 * as printed. No lead sentence on the row: a Register abstract opens with
 * "The Department of Homeland Security (DHS) proposes to", which tells a
 * reader nothing the badge did not, and thirty of them were a wall. The anchor id is on the <details>, so the strip's marks land on
 * the visible row whether or not the browser opens it.
 */

/**
 * Our own article's address on a row: a path on this site, letters, digits, hyphens and slashes only, so a value read
 * from the content files can never be a scheme ("javascript:") or another host ("//"). docExplainers builds it.
 */
const SITE_PATH = /^\/[a-z0-9][a-z0-9/-]*$/;

export function DocRowView({
  doc,
  today,
  comments,
  explainer,
  touches,
}: {
  doc: FeedDoc | PolicyNotice;
  today: string;
  /** regulations.gov's count, while the comment period is open. */
  comments?: CommentCount | null;
  /** Our own article on this document (docExplainers), linked first. */
  explainer?: string;
  /** Who it touches, in the search's own group names; shown on the newest cards. */
  touches?: string[];
}) {
  const corrections = "corrections" in doc ? doc.corrections : [];
  const abstract = doc.abstract?.trim() ?? "";
  const line = dateLine(doc, today);
  const shot = POLICY_SHOTS[doc.documentNumber];
  const window = commentWindow(doc, today);
  const isPost = ANNOUNCEMENT_TYPES.includes(doc.type);
  const isBill = doc.type === BILL_TYPE;
  const isDecision = DECISION_TYPES.includes(doc.type);
  const posted = commentsLine(comments, window?.state === "open");
  // One case name can sit on two dockets, so a court's row is cited by name and number.
  const docket = isDecision && doc.citation?.startsWith("No. ") ? doc.citation : null;

  return (
    <details id={`doc-${doc.documentNumber}`} className="pol-row group">
      <summary className="doc-sum">
        <span className="min-w-0 flex-1">
          <span className="pol-head">
            <span className={`pol-badge ${badgeFill(doc.type)}`}>{typeLabel(doc.type)}</span>{" "}
            <span className="pol-meta">
              {isBill
                ? `Introduced ${dayLabel(doc.publicationDate)}`
                : isDecision
                  ? `Decided ${dayLabel(doc.publicationDate)}`
                  : dayLabel(doc.publicationDate)}
            </span>{" "}
            {isBill && billNumber(doc.documentNumber) ? (
              <span className="font-mono text-sm font-bold text-foreground">{billNumber(doc.documentNumber)}</span>
            ) : null}{" "}
            {!isPost ? <span className="pol-meta">{doc.agencies.join(", ")}</span> : null}{" "}
            {corrections.length > 0 ? (
              <span className="font-mono text-sm font-bold text-muted-foreground">
                corrected {dayLabel(corrections[0]!.publicationDate)}
              </span>
            ) : null}
          </span>{" "}
          {/* The document's own title, in its source's punctuation: a <cite>, upright. */}
          <h3 className="pol-title">
            <cite className="not-italic">{keepWhole(doc.title)}</cite>
            {docket ? <span className="font-normal">{`, ${docket}`}</span> : null}
          </h3>{" "}
          {line ? <span className="mt-1.5 block font-heading text-base font-bold">{line}</span> : null}{" "}
          {posted ? <span className="mt-1 block font-mono text-sm tabular-nums text-soft">{posted}</span> : null}{" "}
          {touches && touches.length > 0 ? <span className="mt-1.5 block text-base">{`Touches: ${touches.join(", ")}`}</span> : null}
        </span>{" "}
        <span className="doc-caret fold-caret mt-1" aria-hidden="true" />
      </summary>{" "}
      <div className="pol-body">
        {/* A ruling's passage is the court's own words, quoted with its punctuation; every other abstract stays a
            paragraph, since some are our own sentence (an OCAHO case's line). */}
        {abstract && doc.type === COURT_TYPE ? (
          <blockquote>
            <p>{abstract}</p>
          </blockquote>
        ) : abstract ? (
          <p>{abstract}</p>
        ) : null}{" "}
        {doc.dates && !isBill ? (
          <p className="mt-3">
            <span className="font-bold text-foreground">Dates, as published: </span>
            {doc.dates}
          </p>
        ) : null}{" "}
        {posted && comments ? (
          <p className="mt-3">
            {comments.countedBy === "regulations.gov"
              ? "The count is regulations.gov's: comments an agency has posted after screening them, so it trails what people have sent."
              : "The count is the Federal Register's copy of regulations.gov's, until regulations.gov answers for this rule."}
          </p>
        ) : null}{" "}
        {!isBill && (doc.citation || doc.action) ? (
          <dl className="pol-facts">
            {doc.action && !isDecision ? (
              <>
                <dt>Action</dt>{" "}
                <dd>{doc.action}</dd>
              </>
            ) : null}{" "}
            {doc.citation ? (
              <>
                <dt>{isDecision ? "Docket" : "Citation"}</dt>{" "}
                <dd>{doc.citation}</dd>
              </>
            ) : null}{" "}
            <dt>Document</dt>{" "}
            <dd>{doc.documentNumber}</dd>
          </dl>
        ) : null}{" "}
        <p className="mt-3 flex flex-wrap gap-x-5">
          {explainer && SITE_PATH.test(explainer) ? (
            <Link href={explainer} className="pol-link link">
              What it means, in plain words
            </Link>
          ) : null}{" "}
          <a href={doc.url} rel="noopener" target="_blank" className="pol-link link">
            {readOn(doc)}
          </a>{" "}
          {doc.pdfUrl ? (
            <a href={doc.pdfUrl} rel="noopener" target="_blank" className="pol-link link">
              PDF
            </a>
          ) : null}{" "}
          {posted && comments?.docketUrl ? (
            <a href={comments.docketUrl} rel="noopener" target="_blank" className="pol-link link">
              The posted comments
            </a>
          ) : null}{" "}
          {window?.state === "open" && doc.commentUrl ? (
            <a href={doc.commentUrl} rel="noopener" target="_blank" className="pol-link link">
              Comment on regulations.gov
            </a>
          ) : null}{" "}
          {corrections.map((c) => (
            <a key={c.documentNumber} href={c.url} rel="noopener" target="_blank" className="pol-link link">
              Correction of {dayLabel(c.publicationDate)}
            </a>
          ))}
        </p>{" "}
        {shot ? (
          <figure className="mt-5 max-w-xl bg-tint p-2 border-2 shadow-hard-sm border-border">
            <SiteImage
              src={`/images/policy/${doc.documentNumber}.webp`}
              width={shot.w}
              height={shot.h}
              sizes="(min-width: 640px) 576px, 100vw"
              alt={`The first page of "${doc.title}" as printed in the Federal Register.`}
              loading="lazy"
              className="h-auto w-full"
            />{" "}
            <figcaption className="mt-2 tabular-nums text-sm text-muted-foreground">
              First page as printed{doc.citation ? `, ${doc.citation}` : ""}.
            </figcaption>
          </figure>
        ) : null}
      </div>
    </details>
  );
}
