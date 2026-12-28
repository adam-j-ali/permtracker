"use client";

import Link from "next/link";
import { Fragment, useRef, useState } from "react";
import { ArrowCounterClockwiseIcon, ArrowLeftIcon, ArrowRightIcon } from "@phosphor-icons/react";

import { BUTTON_WRAPS, buttonVariants } from "@/components/ui/button";
import { keepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { CaveatBox } from "@/components/ui/note";
import { CARD_TITLE } from "@/lib/pageTitle";
import { cn } from "@/lib/utils";
import { START, questionById, resultById, type FormResult } from "@/lib/formChooser";

/**
 * The questions of src/lib/formChooser.ts, one at a time, then the form. Each choice is a button, so the keyboard
 * needs nothing of its own; the new question or answer takes focus, so a screen reader hears it.
 */

/** A form's page here and its fee lines, both read from the site's records by the page. */
export type FormInfo = Record<string, { href: string; fee: readonly string[] }>;

const Answer = ({ r, info, headingRef }: { r: FormResult; info: FormInfo; headingRef: (el: HTMLHeadingElement | null) => void }) => (
  <div>
    <h2 ref={headingRef} tabIndex={-1} className={`${CARD_TITLE} outline-none`}>
      {keepWhole(r.title)}
    </h2>{" "}
    <p className="mt-3 text-lg leading-relaxed">{keepWhole(r.what)}</p>{" "}
    {r.who ? (
      <p className="mt-3 text-base">
        <span className="font-bold">Who files: </span>
        {keepWhole(r.who)}
      </p>
    ) : null}{" "}
    {r.forms.map((f) =>
      info[f] ? (
        <div key={f} className="mt-3 text-base">
          <span className="font-bold">{keepWhole(`${f} fee: `)}</span>
          {info[f].fee.map((line) => (
            <span key={line} className="block sm:inline">
              {keepWhole(line)}{" "}
            </span>
          ))}
        </div>
      ) : null,
    )}{" "}
    {r.warning ? (
      <CaveatBox className="mt-4">
        <p>{keepWhole(r.warning)}</p>
      </CaveatBox>
    ) : null}{" "}
    {r.notes?.length ? (
      <ul className="mt-4 list-disc space-y-2 pl-5 text-base leading-relaxed">
        {r.notes.map((n) => (
          <li key={n}>{keepWhole(n)}</li>
        ))}
      </ul>
    ) : null}{" "}
    {r.attorney ? <p className="mt-4 text-base leading-relaxed text-soft">{keepWhole(r.attorney.includes("attorney") ? r.attorney : `${r.attorney} An attorney can check yours.`)}</p> : null}{" "}
    <ul className="mt-5 flex flex-wrap gap-3">
      {r.forms.map((f) =>
        info[f] ? (
          <li key={f} className="max-w-full">
            <Link href={info[f].href} className={cn(buttonVariants({ variant: "default", size: "lg" }), BUTTON_WRAPS)}>
              {keepWhole(`Our ${f} page`)}
              <ArrowRightIcon aria-hidden="true" className="size-4" />
            </Link>{" "}
          </li>
        ) : null,
      )}
      {r.links?.map((l) => (
        <li key={l.href} className="max-w-full">
          <Link href={l.href} className={cn(buttonVariants({ variant: "outline", size: "lg" }), BUTTON_WRAPS)}>
            {keepWhole(l.label)}
          </Link>{" "}
        </li>
      ))}
    </ul>{" "}
    <p className="mt-4 text-base text-soft">
      {"From "}
      {r.source.map((s, i) => (
        <Fragment key={s.href}>
          {i ? " and " : ""}
          <NewTabLink inline href={s.href}>
            {keepWhole(s.label)}
          </NewTabLink>
        </Fragment>
      ))}
      {", read December 26, 2026."}
    </p>
  </div>
);

export function FormChooser({ info }: { info: FormInfo }) {
  const [path, setPath] = useState<string[]>([START]);
  const moved = useRef(false);
  const at = path[path.length - 1]!;
  const question = questionById.get(at);
  const result = resultById.get(at);
  // Focus follows a choice, never the first load.
  const focus = (el: HTMLHeadingElement | null) => {
    if (el && moved.current) {
      moved.current = false;
      el.focus();
    }
  };
  const go = (next: string[]) => {
    moved.current = true;
    setPath(next);
  };

  return (
    <div className="ph-no-capture object p-5 sm:p-8" data-ph-no-capture>
      {question ? (
        <div key={question.id}>
          <p className="text-sm text-muted-foreground">{`Question ${path.length}`}</p>{" "}
          <h2 ref={focus} tabIndex={-1} className={`mt-1 ${CARD_TITLE} outline-none`}>
            {keepWhole(question.ask)}
          </h2>{" "}
          <ul className="mt-4 grid grid-cols-1 gap-2 [&>*]:min-w-0">
            {question.options.map((o) => (
              <li key={o.label}>
                <button
                  type="button"
                  onClick={() => go([...path, o.to])}
                  className="flex min-h-11 w-full items-center justify-between gap-3 border-2 border-foreground bg-card px-3 py-2 text-left text-base hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <span>{keepWhole(o.label)}</span>
                  <ArrowRightIcon aria-hidden="true" className="size-4 shrink-0" />
                </button>{" "}
              </li>
            ))}
          </ul>
        </div>
      ) : result ? (
        <Answer key={result.id} r={result} info={info} headingRef={focus} />
      ) : null}{" "}
      {path.length > 1 ? (
        <div className="mt-6 flex flex-wrap gap-3 border-t-2 border-border pt-4">
          <button type="button" onClick={() => go(path.slice(0, -1))} className={buttonVariants({ variant: "outline", size: "lg" })}>
            <ArrowLeftIcon aria-hidden="true" className="size-4" /> Back
          </button>{" "}
          <button type="button" onClick={() => go([START])} className={buttonVariants({ variant: "outline", size: "lg" })}>
            <ArrowCounterClockwiseIcon aria-hidden="true" className="size-4" /> Start over
          </button>
        </div>
      ) : null}
    </div>
  );
}
