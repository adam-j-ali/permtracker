"use client";

import { keepWhole } from "@/components/ui/keep-whole";
import { MARK_CODES, type PackedRival } from "@/lib/compare/markCodes";

import { MARK_WORD, MarkIcon } from "./marks";

/**
 * What each mark on /compare rests on: every tracker's answer to every row, with the note and, where there is one,
 * the tracker's own words and the page they're on. Drawn from packed data (src/lib/compare/packEvidence.ts, shapes in markCodes.ts), so the
 * list is carried in the page's data once; the HTML the server sends is the same as before.
 */
export function RivalEvidence({
  rows,
  rivals,
  urls = [],
}: {
  rows: readonly string[];
  rivals: readonly PackedRival[];
  /** The pages the cells name by number. */
  urls?: readonly string[];
}) {
  return (
    <div className="mt-6 space-y-10">
      {rivals.map((t) => (
        <section key={t.slug} aria-labelledby={`ev-${t.slug}`}>
          <h3 id={`ev-${t.slug}`} className="font-heading text-lg font-bold">
            {`${t.name}, mark by mark `}
          </h3>{" "}
          {/* Its rows are styled by `.tm-ev` (globals.css): several hundred of them, and a class string on each
              part of each was a tenth of the page. */}
          <ul className="tm-ev mt-3 space-y-3">
            {t.cells.map(([code, note, quote, page, checked], i) => {
              const url = typeof page === "number" ? urls[page] : page;
              const mark = MARK_CODES[code] ?? "unknown";
              return (
                <li key={rows[i] ?? i}>
                  <MarkIcon mark={mark} />{" "}
                  <div>
                    <p>
                      {/* One string where one will do: React marks each join in the HTML, several thousand of them. */}
                      <b>{keepWhole(`${rows[i] ?? ""}:`)}</b>
                      {` ${MARK_WORD[mark]}${note ? ". " : ""}`}
                      {note ? keepWhole(note) : null}
                      {/* A question added after the site was read carries the day it was answered. */}
                      {checked ? `. Checked ${checked} ` : " "}
                    </p>
                    {url ? (
                      <p>
                        {/* A <q>: the browser draws the curly quotes, and checkers can tell the rival's own words
                            (dashes and all) from ours. */}
                        {quote ? <><q>{keepWhole(quote)}</q>{" "}</> : null}
                        <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="link">
                          {url.replace(/^https?:\/\//, "")}
                        </a>
                      </p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
