"use client";

import { useRef, useState } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";

import { PostedLineFigure } from "@/components/uscis/PostedLineFigure";
import { failureFromError, failureFromResponse, FetchFailureError } from "@/lib/fetchFailure";
import { primeClearance } from "@/lib/net/clearance";
import { dataFetch } from "@/lib/net/dataFetch";
import { isCheckedRequest } from "@/lib/net/dataRoutes";
import type { PostedChoice, PostedLine } from "@/lib/postedHistory";
import { cn } from "@/lib/utils";

/**
 * A select whose chosen words wrap: USCIS's category names are longer than a phone's width, and a closed select cuts
 * them off. The words are drawn here and the select lies over them, unseen, with its own list, keys and name.
 */
function Chooser({
  label,
  value,
  options,
  onFocus,
  onPick,
}: {
  label: string;
  value: string;
  options: readonly { value: string; words: string }[];
  onFocus: () => void;
  onPick: (value: string) => void;
}) {
  return (
    <label className="grid grid-cols-1 content-start gap-1 text-base [&>*]:min-w-0">
      <span className="font-bold">{label}</span>{" "}
      <span className="relative flex min-h-11 items-center justify-between gap-2 border-2 border-input bg-background px-2 py-1.5 focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2">
        <span aria-hidden="true">{options.find((o) => o.value === value)?.words}</span>{" "}
        <CaretDownIcon aria-hidden="true" className="size-5 shrink-0" />{" "}
        <select value={value} onFocus={onFocus} onChange={(e) => onPick(e.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0">
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.words}
            </option>
          ))}
        </select>
      </span>
    </label>
  );
}

/**
 * A form page's posted-time line with its chooser: the category, then the office where USCIS posts it at more than
 * one. The page ships the line it opens on and the rows to pick from; any other row's line is asked of
 * /api/uscis-posted-history when it's picked, and kept for the visit. One line is drawn at a time, so each keeps its
 * own scale and its words.
 *
 * The route sits behind Cloudflare's browser check, so the check starts out of sight when a reader first reaches for
 * the chooser, not on every page view: a reader who never picks never loads it.
 */

const ROUTE = "/api/uscis-posted-history";
const TIMEOUT_MS = 15_000;

const choiceKey = (c: { form: string; subtype: string }) => `${c.form}|${c.subtype}`;
const lineKey = (l: { form: string; subtype: string; office: string }) => `${l.form}|${l.subtype}|${l.office}`;

export function PostedHistoryPicker({ choices, initial }: { choices: readonly PostedChoice[]; initial: PostedLine }) {
  const [line, setLine] = useState(initial);
  const [picked, setPicked] = useState({ key: choiceKey(initial), office: initial.office });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const kept = useRef(new Map<string, PostedLine>([[lineKey(initial), initial]]));
  const asking = useRef<AbortController | null>(null);

  const choice = choices.find((c) => choiceKey(c) === picked.key) ?? choices[0];
  const manyForms = new Set(choices.map((c) => c.form)).size > 1;

  const prime = () => {
    if (isCheckedRequest(ROUTE, window.location.origin)) primeClearance();
  };

  const shown = (next: PostedLine) => {
    setLine(next);
    setBusy(false);
    setSaid(`${next.label}. ${next.now}`);
  };

  const show = (form: string, subtype: string, office: string) => {
    setPicked({ key: choiceKey({ form, subtype }), office });
    setError(null);
    asking.current?.abort();
    asking.current = null;
    const key = lineKey({ form, subtype, office });
    const hit = kept.current.get(key);
    if (hit) {
      shown(hit);
      return;
    }
    const ask = new AbortController();
    asking.current = ask;
    setBusy(true);
    setSaid("Loading the posted times for that row.");
    const query = new URLSearchParams({ form, subtype, office }).toString();
    dataFetch(`${ROUTE}?${query}`, { signal: ask.signal, timeoutMs: TIMEOUT_MS })
      .then(async (res) => {
        if (!res.ok) throw new FetchFailureError(await failureFromResponse(res));
        const body = (await res.json().catch(() => null)) as { ok?: boolean; line?: PostedLine } | null;
        if (!body?.ok || !body.line || !Array.isArray(body.line.points)) {
          throw new FetchFailureError({ kind: "server", status: res.status, retryAfterSec: null, message: "The answer couldn't be read. Try again." });
        }
        kept.current.set(key, body.line);
        if (asking.current === ask) shown(body.line);
      })
      .catch((e: unknown) => {
        // A newer pick called this one off: that pick says what's shown.
        if (asking.current !== ask) return;
        setBusy(false);
        setSaid("");
        setError(failureFromError(e, TIMEOUT_MS).message);
      });
  };

  const pickCategory = choices.length > 1;
  const pickOffice = !!choice && choice.offices.length > 1;

  return (
    <div>
      {pickCategory || pickOffice ? (
        <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
          {pickCategory ? (
            <Chooser
              label="Category"
              value={picked.key}
              options={choices.map((c) => ({ value: choiceKey(c), words: manyForms ? `${c.form}: ${c.label}` : c.label }))}
              onFocus={prime}
              onPick={(value) => {
                const next = choices.find((c) => choiceKey(c) === value);
                if (next) show(next.form, next.subtype, next.lead);
              }}
            />
          ) : null}{" "}
          {pickOffice && choice ? (
            <Chooser
              label="Office"
              value={picked.office}
              options={choice.offices.map((o) => ({ value: o.code, words: o.name }))}
              onFocus={prime}
              onPick={(office) => show(choice.form, choice.subtype, office)}
            />
          ) : null}
        </div>
      ) : null}{" "}
      <div aria-busy={busy} className={cn(busy && "opacity-60")}>
        {/* Keyed by row, so the chart's readout starts fresh on each line. */}
        <PostedLineFigure key={lineKey(line)} line={line} />
      </div>{" "}
      {error ? (
        <p role="alert" className="mt-3 border-2 border-data-bad bg-soft-bad p-3 text-base font-bold">
          {error}
        </p>
      ) : null}{" "}
      <p role="status" className="sr-only">
        {said}
      </p>
    </div>
  );
}
