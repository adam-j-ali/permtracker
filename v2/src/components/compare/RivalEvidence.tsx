"use client";

import { keepWhole } from "@/components/ui/keep-whole";
import { MARK_CODES, type PackedRival } from "@/lib/compare/markCodes";

import { MARK_WORD, MarkIcon } from "./marks";

/**
 * What each mark on /compare rests on: every tracker's answer to every row, with the note and, where there is one,
 * the tracker's own words and the page they're on. Drawn from packed data (src/lib/compare/packEvidence.ts, shapes in markCodes.ts), so the
 * list is carried in the page's data once; the HTML the server sends is the same as before.
 */
export function RivalEvidence({ rows, rivals }: { rows: readonly string[]; rivals: readonly PackedRival[] }) {
  return (
    <div className="mt-6 space-y-10">
      {rivals.map((t) => (
        <section key={t.slug} aria-labelledby={`ev-${t.slug}`}>
          <h3 id={`ev-${t.slug}`} className="font-heading text-lg font-bold">
            {t.name}{" "}
          </h3>{" "}
          <ul className="mt-3 space-y-3">
            {t.cells.map(([code, note, quote, url, checked], i) => {
              const mark = MARK_CODES[code] ?? "unknown";
              return (
                <li key={rows[i] ?? i} className="flex items-start gap-3 text-base">
                  <MarkIcon mark={mark} className="mt-0.5 size-6 shrink-0" />{" "}
                  <div className="min-w-0">
                    <p>
                      <span className="font-semibold">{keepWhole(rows[i] ?? "")}:</span> {MARK_WORD[mark]}
                      {note ? <>. {keepWhole(note)}</> : null}
                      {/* A question added after the site was read carries the day it was answered. */}
                      {checked ? <>. Checked {checked}</> : null}{" "}
                    </p>
                    {url ? (
                      <p className="mt-0.5 break-words text-sm text-soft">
                        {/* A <q>: the browser draws the curly quotes, and checkers can tell the rival's own words
                            (dashes and all) from ours. */}
                        {quote ? <><q>{keepWhole(quote)}</q>{" "}</> : null}
                        <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="link py-[14px] sm:py-0">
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
