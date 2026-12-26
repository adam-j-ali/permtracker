"use client";

import { useId, useState } from "react";
import { useMutation } from "convex/react";
import { PlusIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { LATER_DECISIONS_OPEN } from "@convex/lib/laterDecisions";
import { longDate } from "@convex/lib/months";
import { easternDay } from "@convex/lib/time";
import { Button } from "@/components/ui/button";
import { KeepWhole } from "@/components/ui/keep-whole";
import { plainError } from "@/lib/caseWriteErrors";
import {
  removingStepRfe,
  savingStepRfe,
  STEP_RFE_QUESTIONS,
  stepRfeDoubt,
  stepRfeFiledOn,
  stepRfeLatest,
  stepRfeOf,
  stepRfeOffered,
  stepRfePending,
  stepRfeProblems,
  stepSentChoices,
  type StepRfeDraft,
  type StepRfeForm,
  type StepRfeQuestion,
  type StepSent,
} from "@/lib/myCase/stepRfe";
import { caseTypeOf } from "@/lib/perm";
import { toast } from "@/lib/toast";
import { useUnsavedEdit } from "@/components/cases/detail/UnsavedEdits";
import { cn } from "@/lib/utils";
import { Tile } from "./MyCaseDetails";

const CONTROL =
  "h-12 w-full min-w-0 border-2 border-input bg-card px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

/** The id a Tile of that name carries, so the focus goes back to it once its question closes. */
const tileId = (field: string) => `my-case-${field}`;
function refocus(id: string) {
  requestAnimationFrame(() => document.getElementById(id)?.focus());
}

/** The questions a request for evidence asks, one at a time, in the order of src/lib/myCase/stepRfe.ts. */
const RFE_ASKS: Record<StepRfeQuestion, { tile: string; question: string; help: string; optional?: true }> = {
  receivedDate: { tile: "Came", question: "What day did the request come?", help: "The date on the notice from USCIS." },
  responseDueDate: { tile: "Answer due", question: "When is your answer due?", help: "Type the due date printed on the notice." },
  responseSubmittedDate: {
    tile: "Answered",
    question: "What day did you send your answer?",
    help: "Leave it empty if you haven't answered yet.",
    optional: true,
  },
};
const PETITION_ASKS: Partial<Record<StepRfeQuestion, { question: string; help?: string }>> = {
  responseDueDate: { question: "When is the answer due?" },
  responseSubmittedDate: { question: "What day was the answer sent?", help: "Leave it empty if it hasn't been answered yet." },
};

/** What USCIS sent, as the step asks it, heads it and names it in a question. */
const SENT: Record<StepSent, { choice: string; head: string; word: string }> = {
  rfe: { choice: "A request for evidence", head: "Request for evidence", word: "request" },
  deny: { choice: "A notice of intent to deny", head: "Notice of intent to deny", word: "notice" },
  revoke: { choice: "A notice of intent to revoke", head: "Notice of intent to revoke", word: "notice" },
};

/**
 * A request for evidence on the petition, the I-485, the work permit or the travel document (src/lib/myCase/stepRfe.ts), saved
 * through the case's own update as an entry naming the form. Once the form is filed and undecided, "USCIS asked for
 * more evidence" adds one, a question at a
 * time: the day it came, the due date printed on the notice, and the day answered, which is optional. Once it's there,
 * each day is a tile that opens its own question, and the request can be removed. While a notice of intent to deny or
 * revoke can be kept (stepSentChoices), the first question is which one came, asked only when more than one can have.
 * The due day is typed once, from the notice: the shared calculator says the latest it can be, and a later one is
 * questioned once before it's kept.
 */
export function StepRfe({
  caseId,
  caseData,
  form,
  heading: Heading = "h5",
}: {
  caseId: Id<"cases">;
  caseData: Record<string, unknown>;
  form: StepRfeForm;
  /** Its heading's level where it's drawn: a road step's own headings are h4. */
  heading?: "h3" | "h5";
}) {
  const update = useMutation(api.cases.update);
  const entry = stepRfeOf(caseData.rfeEntries, form);
  const pending = stepRfePending(form, caseData);
  // An H-1B's or H-2's own petition, which its employer files and usually answers for.
  const petition = form === "I-129" && stepRfeOffered(form, caseData) && caseTypeOf(caseData as Parameters<typeof caseTypeOf>[0]) !== "green-card";
  const choices = stepSentChoices(form, caseData);
  // One step can hold three forms' requests, so each one's tiles and button carry its form.
  const RFE_TILE = (q: StepRfeQuestion) => `stepRfe-${form}-${q}`;
  const RFE_ADD = `stepRfe-${form}-add`;
  const inputId = useId();
  const helpId = useId();
  const noteId = useId();
  const headId = useId();
  // Nothing open; "new", the three questions in turn; or one question of the saved request.
  const [open, setOpen] = useState<"new" | StepRfeQuestion | null>(null);
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState<StepSent | null>(null);
  const [draft, setDraft] = useState<StepRfeDraft>({ receivedDate: "", responseDueDate: "", responseSubmittedDate: null });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const saved = open === "new" ? undefined : entry;
  useUnsavedEdit(open !== null && STEP_RFE_QUESTIONS.some((q) => (draft[q] ?? "") !== (saved?.[q] ?? "")));
  // The two days a doubt was last said about, so saving them again keeps them.
  const [doubted, setDoubted] = useState<string | null>(null);
  // An O-1 case that keeps a request as two days of its own shows those instead (road.ts), until they're cleared.
  if (!stepRfeOffered(form, caseData) || (!entry && ((!pending && choices.length === 0) || (form === "I-129" && !petition && caseData.o1RfeIssuedDate)))) return null;

  const question: StepRfeQuestion = open === "new" ? STEP_RFE_QUESTIONS[at]! : open ?? "receivedDate";
  // The employer or its lawyer usually answers a petition's request, so its questions don't say "you".
  const sent: StepSent = open === "new" ? (picked ?? choices[0] ?? "rfe") : (entry?.notice ?? "rfe");
  const asked = { ...RFE_ASKS[question], ...(form === "I-140" || petition ? PETITION_ASKS[question] : {}) };
  const ask = { ...asked, question: asked.question.replace("the request", `the ${SENT[sent].word}`) };
  // Which one came is asked first, and only when more than one can have.
  const asksWhich = open === "new" && picked === null && choices.length > 1;
  const askedBefore = choices.length > 1 ? 1 : 0;
  const finish = (focus: string) => {
    setOpen(null);
    setNote(null);
    refocus(focus);
  };
  const begin = (which: "new" | StepRfeQuestion) => {
    setDraft(
      which === "new" || !entry
        ? { receivedDate: "", responseDueDate: "", responseSubmittedDate: null }
        : { receivedDate: entry.receivedDate, responseDueDate: entry.responseDueDate, responseSubmittedDate: entry.responseSubmittedDate ?? null },
    );
    setAt(0);
    setPicked(null);
    setNote(null);
    setDoubted(null);
    setRemoving(false);
    setOpen(which);
  };
  const write = async (rfeEntries: ReturnType<typeof removingStepRfe>, focus: string, done: string) => {
    setBusy(true);
    try {
      await update({ id: caseId, rfeEntries });
      toast.success(done);
      finish(focus);
      return true;
    } catch (e) {
      setNote(plainError(e, "That couldn't be saved just now. Try again in a minute."));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const submit = async () => {
    const problems = stepRfeProblems(form, draft, stepRfeFiledOn(form, caseData), easternDay(), sent);
    // Asking in turn: a question moves on once nothing is wrong with it or the ones before it.
    const upTo = open === "new" ? at : STEP_RFE_QUESTIONS.length - 1;
    const problem = problems.find((p) => STEP_RFE_QUESTIONS.indexOf(p.question) <= upTo);
    if (problem) {
      if (open === "new") setAt(STEP_RFE_QUESTIONS.indexOf(problem.question));
      setNote(problem.message);
      return;
    }
    const days = `${draft.receivedDate} ${draft.responseDueDate}`;
    const doubt = question === "responseSubmittedDate" || doubted === days ? null : stepRfeDoubt(draft, sent);
    if (doubt) {
      setDoubted(days);
      setNote(doubt);
      return;
    }
    if (open === "new" && at < STEP_RFE_QUESTIONS.length - 1) {
      setAt(at + 1);
      setNote(null);
      return;
    }
    const id = open === "new" ? null : (entry?.id ?? null);
    await write(savingStepRfe(caseData.rfeEntries, form, id, draft, undefined, sent), tileId(RFE_TILE(question)), "Saved.");
  };
  const value = draft[question] ?? "";
  const latest = stepRfeLatest(draft, sent);

  // The one way in: with nothing recorded it stands alone, with no heading over an empty section, and once the last one
  // is answered it follows it.
  const adds = (
    <button
      type="button"
      id={tileId(RFE_ADD)}
      onClick={() => begin("new")}
      className="link mt-2 flex min-h-11 items-center gap-2 text-left text-base font-semibold"
    >
      <PlusIcon className="size-4 shrink-0" weight="bold" aria-hidden="true" />{" "}
      <span>
        {choices[0] === "revoke" ? "USCIS sent a notice about this approval" : choices.length > 1 ? "USCIS sent a request or a notice" : "USCIS asked for more evidence"}
        {/* A road step can hold three forms, each with its own button. */}
        {Heading === "h5" && choices[0] !== "revoke" ? <KeepWhole>{` about the ${form}`}</KeepWhole> : null}
      </span>
    </button>
  );
  if (!entry && !open) return adds;

  return (
    <div role="group" aria-labelledby={headId} className="mt-4">
      <Heading id={headId} className="font-heading text-lg font-bold">
        {asksWhich ? "From USCIS" : SENT[sent].head}
      </Heading>{" "}
      {asksWhich ? (
        <div
          className="mt-2 border-2 border-foreground bg-card p-4"
          onKeyDown={(e) => {
            if (e.key === "Escape") finish(tileId(RFE_ADD));
          }}
        >
          <p className="text-sm font-semibold text-muted-foreground">{`Question 1 of ${STEP_RFE_QUESTIONS.length + 1}`}</p>{" "}
          <p id={helpId} className="mt-1 text-lg font-semibold">
            What did USCIS send?
          </p>{" "}
          <div role="group" aria-labelledby={helpId} className="mt-2 flex flex-wrap gap-2">
            {choices.map((s, i) => (
              <Button key={s} type="button" variant="outline" className="min-h-11" autoFocus={i === 0} onClick={() => setPicked(s)}>
                {SENT[s].choice}
              </Button>
            ))}{" "}
            <Button type="button" variant="ghost" className="min-h-11" onClick={() => finish(tileId(RFE_ADD))}>
              Cancel
            </Button>
          </div>
        </div>
      ) : open ? (
        <form
          className="mt-2 border-2 border-foreground bg-card p-4"
          onKeyDown={(e) => {
            if (e.key === "Escape") finish(entry && open !== "new" ? tileId(RFE_TILE(question)) : tileId(RFE_ADD));
          }}
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {open === "new" ? <p className="text-sm font-semibold text-muted-foreground">{`Question ${at + 1 + askedBefore} of ${STEP_RFE_QUESTIONS.length + askedBefore}`}</p> : null}{" "}
          <label htmlFor={inputId} className="mt-1 block text-lg font-semibold">
            {ask.question}
            {ask.optional ? <span className="font-normal text-muted-foreground"> (optional)</span> : null}
          </label>{" "}
          <p id={helpId} className="mt-1 text-base text-muted-foreground">
            {ask.help}
            {question === "responseDueDate" && latest ? ` It can't be later than ${longDate(latest)}.` : null}
          </p>{" "}
          <div className="mt-2 sm:w-72">
            <input
              key={question}
              id={inputId}
              type="date"
              value={value}
              onChange={(e) => setDraft((d) => ({ ...d, [question]: question === "responseSubmittedDate" ? e.target.value || null : e.target.value }))}
              className={cn(CONTROL, "min-w-0")}
              aria-describedby={`${helpId} ${noteId}`}
              aria-required={!ask.optional}
              autoFocus
            />
          </div>{" "}
          <p id={noteId} role="status" className={cn("text-sm font-semibold text-data-warn-ink", note ? "mt-2" : "sr-only")}>
            {note ? <KeepWhole>{note}</KeepWhole> : ""}
          </p>{" "}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button type="submit" size="sm" loading={busy} className="min-h-11">
              {open === "new" && at < STEP_RFE_QUESTIONS.length - 1 ? "Next" : "Save"}
            </Button>{" "}
            {open === "new" && at > 0 ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-11"
                disabled={busy}
                onClick={() => {
                  setAt(at - 1);
                  setNote(null);
                }}
              >
                Back
              </Button>
            ) : null}{" "}
            <Button type="button" variant="ghost" size="sm" className="min-h-11" disabled={busy} onClick={() => finish(entry && open !== "new" ? tileId(RFE_TILE(question)) : tileId(RFE_ADD))}>
              Cancel
            </Button>
          </div>
        </form>
      ) : entry ? (
        <>
          <div className="mt-2 grid grid-cols-1 gap-2 min-[440px]:grid-cols-2 sm:grid-cols-3 [&>*]:min-w-0">
            {STEP_RFE_QUESTIONS.map((q) => (
              <Tile key={q} f={{ field: RFE_TILE(q), label: RFE_ASKS[q].tile, kind: "date", value: entry[q] ?? null }} onOpen={() => begin(q)} short />
            ))}
          </div>{" "}
          {removing ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <p className="w-full text-base font-semibold">{`Remove this ${SENT[sent].head.toLowerCase()}?`}</p>{" "}
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="min-h-11"
                loading={busy}
                onClick={async () => {
                  if (await write(removingStepRfe(caseData.rfeEntries, form, entry.id), tileId(RFE_ADD), "Removed.")) setRemoving(false);
                }}
              >
                Remove
              </Button>{" "}
              <Button type="button" variant="ghost" size="sm" className="min-h-11" disabled={busy} onClick={() => setRemoving(false)}>
                Keep it
              </Button>
            </div>
          ) : (
            <button type="button" onClick={() => setRemoving(true)} className="mt-2 inline-flex min-h-11 items-center text-base font-semibold text-data-bad-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {`Remove this ${SENT[sent].word}`}
            </button>
          )}{" "}
          <p role="status" className={cn("text-sm font-semibold text-data-warn-ink", note ? "mt-2" : "sr-only")}>
            {note ? <KeepWhole>{note}</KeepWhole> : ""}
          </p>
          {/* Another, once this one is answered, on a petition's own case or while notices can be kept: the older flow holds one a form. */}
          {(LATER_DECISIONS_OPEN || petition) && choices.length > 0 ? adds : null}
        </>
      ) : null}
    </div>
  );
}
