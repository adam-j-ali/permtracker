"use client";

import { Fragment, useEffect, useId, useState } from "react";
import { ArrowDownIcon, ArrowUpIcon } from "@phosphor-icons/react";

import { FoldCaret } from "@/components/data/Fold";
import { SocPicker } from "@/components/soc/SocPicker";
import { ChoiceRow } from "@/components/ui/choice-row";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { formatInt, formatShareOf } from "@/lib/format";
import { dataFetch } from "@/lib/net/dataFetch";
import { SOC_CODE_RE, socGroup } from "@/lib/socCode";
import { cn } from "@/lib/utils";
import { filePeriod, type WageCodesAnswer } from "@/lib/wageCodes";

/**
 * Which job code DOL set when employers suggested this one: a box, a sentence and the bars. A record of past answers
 * from DOL's newest wage-request file (/api/wage-codes), never what it will do next.
 */

type State = { kind: "idle" } | { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; answer: WageCodesAnswer };

const code = (c: string) => <span className="whitespace-nowrap">{c}</span>;

function useWageCodes(soc: string): State {
  const [state, setState] = useState<State>({ kind: "idle" });
  const asked = SOC_CODE_RE.test(soc.trim()) ? soc.trim() : null;
  useEffect(() => {
    if (!asked) {
      setState({ kind: "idle" });
      return;
    }
    let live = true;
    setState({ kind: "loading" });
    dataFetch(`/api/wage-codes?soc=${encodeURIComponent(asked)}`)
      .then(async (r) => {
        const j = (await r.json().catch(() => null)) as ({ ok?: boolean; message?: string } & WageCodesAnswer) | null;
        if (!live) return;
        if (r.ok && j?.ok) setState({ kind: "ready", answer: j });
        else setState({ kind: "error", message: j?.message ?? "DOL's past answers couldn't be read just now." });
      })
      .catch(() => live && setState({ kind: "error", message: "That didn't go through, which usually means the connection dropped." }));
    return () => {
      live = false;
    };
  }, [asked]);
  return state;
}

/** The wage beside the first bar's: an arrow and words, green when higher and amber when lower. */
function PayLabel({ pay }: { pay: number }) {
  const Icon = pay > 0 ? ArrowUpIcon : pay < 0 ? ArrowDownIcon : null;
  return (
    <span className={cn("inline-flex items-center gap-1 text-sm font-semibold", pay > 0 ? "text-data-good-ink" : pay < 0 ? "text-data-warn-ink" : "text-soft")}>
      {Icon ? <Icon aria-hidden="true" weight="bold" className="size-4" /> : null}
      {pay === 0 ? "Same wage" : `${Math.abs(pay)}% ${pay > 0 ? "higher" : "lower"} wage`}
    </span>
  );
}

function Bar({ soc, title, n, total, pay }: { soc?: string; title: string; n: number; total: number; pay?: number }) {
  return (
    <li>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="min-w-0 text-base font-semibold">
          {soc ? <>{code(soc)} </> : null}
          {keepWhole(title)}
        </p>{" "}
        <p className="flex flex-wrap items-baseline gap-x-3 text-sm">
          {pay !== undefined ? <PayLabel pay={pay} /> : null}{" "}
          <span className="tabular-nums">
            <b className="font-semibold">{formatShareOf(n, total)}</b> {`(${formatInt(n)})`}
          </span>
        </p>
      </div>{" "}
      <div aria-hidden="true" className="mt-1.5 h-4 border border-input bg-sage">
        <div className={cn("h-full", soc ? "bg-data-good-ink" : "bg-muted-foreground")} style={{ width: `${(100 * n) / total}%` }} />
      </div>
    </li>
  );
}

function Answer({ answer, picked, onPick }: { answer: WageCodesAnswer; picked: string | null; onPick: (code: string) => void }) {
  if (answer.kind === "few" && answer.n === 0) {
    return <p className="text-lg leading-relaxed">No PERM wage request in this file suggested {code(answer.code)}.</p>;
  }
  if (answer.kind === "few") {
    return (
      <p className="text-lg leading-relaxed">
        {`Only ${formatInt(answer.n)} PERM wage ${answer.n === 1 ? "request" : "requests"}`} suggested{" "}
        {code(answer.code)} in this file, and we show a code&apos;s record from {answer.floor} up.
      </p>
    );
  }
  const r = answer.records.find((x) => x.code === picked) ?? answer.records[0]!;
  const top = r.set[0]!;
  const same = top.soc === socGroup(r.code);
  return (
    <>
      {answer.records.length > 1 ? (
        <ChoiceRow label="Which ending?" options={answer.records.map((x) => ({ value: x.code, label: x.code, ariaLabel: `${x.code}, ${x.title}` }))} value={r.code} onChange={onPick} className="mb-5" />
      ) : null}{" "}
      <p className="text-lg leading-relaxed">
        When employers suggested {code(r.code)}, {keepWhole(r.title)}, DOL most often set {same ? "the same code" : <>{code(top.soc)}, {keepWhole(top.title)}</>}:{" "}
        {`${formatInt(top.n)} of ${formatInt(r.n)} PERM wage requests.`}
      </p>{" "}
      {r.retired ? (
        <p className="mt-2 text-base leading-relaxed text-soft">
          {code(socGroup(r.code)!)} is an older number for this job. The 2018 list replaced it, so a new number here is mostly a renumbering.
        </p>
      ) : null}{" "}
      {r.oneEmployer ? (
        <p className="mt-2 text-base leading-relaxed text-soft">
          One employer filed more than half of these requests, so this mostly shows how DOL read that employer&apos;s jobs.
        </p>
      ) : null}{" "}
      {r.set.some((s) => s.pay !== undefined) ? <p className="mt-2 text-sm text-soft">Each wage is compared with {code(top.soc)}.</p> : null}{" "}
      <ul className="mt-5 space-y-4" aria-label={`The codes DOL set when employers suggested ${r.code}`}>
        {r.set.map((s) => (
          <Fragment key={s.soc}>
            <Bar soc={s.soc} title={s.title} n={s.n} total={r.n} pay={s.pay} />{" "}
          </Fragment>
        ))}
        {r.other > 0 ? <Bar title="Other codes" n={r.other} total={r.n} /> : null}
      </ul>
    </>
  );
}

function HowWeCount({ answer, picked }: { answer: WageCodesAnswer; picked: string | null }) {
  const r = answer.kind === "records" ? (answer.records.find((x) => x.code === picked) ?? answer.records[0]!) : null;
  return (
    <details className="group/fold mt-6 border-y border-border">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 py-2 text-base font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        How we count this <FoldCaret />
      </summary>{" "}
      <div className="space-y-3 pb-4 text-base leading-relaxed text-soft">
        <p>These are past answers, and DOL reads each job&apos;s duties, which it doesn&apos;t publish.</p>{" "}
        {r?.set.some((s) => s.pay !== undefined) ? (
          <p>
            The wage difference compares each code with the first one, for PERM requests at the same wage level in the same state. It&apos;s left
            out where too few requests can be compared.
          </p>
        ) : null}{" "}
        {r && socGroup(r.code) === "15-1299" ? (
          <p>
            DOL&apos;s answer never carries the ending <KeepWhole>{"O*NET"}</KeepWhole> adds, such as .09, so we don&apos;t count a dropped ending as a
            change. That doesn&apos;t explain this one: DOL set {code("15-1299")} itself on{" "}
            {r.kept === 0 ? `none of these ${formatInt(r.n)} requests.` : `only ${formatInt(r.kept)} of these ${formatInt(r.n)} requests.`}
          </p>
        ) : null}{" "}
        <p>
          Source: DOL&apos;s <span className="break-all">{answer.file}</span>, {filePeriod(answer.file, answer.fiscalYear)}, PERM requests only.
        </p>
      </div>
    </details>
  );
}

export function CodesDolSet({ requests, kept, initialSoc = "" }: { requests: number; kept: number; initialSoc?: string }) {
  const id = useId();
  const [soc, setSoc] = useState(initialSoc);
  const [picked, setPicked] = useState<string | null>(null);
  const state = useWageCodes(soc);
  return (
    <div className="mt-4 max-w-3xl">
      <p className="text-lg leading-relaxed">
        DOL set a different job code than the employer suggested on {formatShareOf(requests - kept, requests)} of PERM wage requests.
      </p>{" "}
      <div className="mt-5 max-w-md">
        <Label htmlFor={id}>The job code the employer suggested</Label>{" "}
        <SocPicker
          id={id}
          name="suggested-soc"
          value={soc}
          // The picker answers with six digits; a code typed with its O*NET ending keeps it.
          onChange={(v) => {
            setSoc((was) => (v === socGroup(was) && SOC_CODE_RE.test(was) ? was : v));
            setPicked(null);
          }}
          showPicked={false}
          placeholder="15-1299.09, or a job title"
          className="mt-1.5 min-h-11 w-full min-w-0 border-2 border-input bg-background px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        />
      </div>{" "}
      <div className="mt-6" aria-live="polite">
        {state.kind === "loading" ? <p className="text-base text-soft">Reading DOL&apos;s past answers…</p> : null}
        {state.kind === "error" ? <p className="text-base">{state.message}</p> : null}
        {state.kind === "ready" ? <Answer answer={state.answer} picked={picked} onPick={setPicked} /> : null}
      </div>{" "}
      {state.kind === "ready" ? <HowWeCount answer={state.answer} picked={picked} /> : null}
    </div>
  );
}
