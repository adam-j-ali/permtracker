"use client";

/**
 * The case page's to-dos: the dated notes still to be done (convex/lib/todos.ts), a line and a day to add one, and the
 * ones the case's own decisions call for, offered and never added by themselves. A person's own case says them in their
 * words. None on a closed case.
 */
import { useState, type FormEvent, type ReactNode } from "react";

import { longDate } from "@convex/lib/months";
import { todosOf, type Todo, type TodoCase } from "@convex/lib/todos";
import { NOTES_PER_CASE_MAX, liveNotes, notesLimitMessage } from "@/components/forms/notesLimit";
import { Button } from "@/components/ui/button";
import { Fold } from "@/components/ui/fold";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PagedList } from "@/components/ui/paged-list";
import type { NoteEntry } from "@/lib/forms/case-form-schema";
import { generateNoteId } from "@/lib/forms/noteId";
import { FIELD_BOX } from "@/lib/fieldBox";
import { CARD_TITLE } from "@/lib/pageTitle";
import { readerToday } from "@/lib/readerToday";
import { todoOffers } from "@/lib/todos/offers";
import { daysBetween } from "@convex/lib/time";
import { cn } from "@/lib/utils";
import { SavedFactAsk } from "@/components/cases/detail/SavedFactAsk";
import { TodoPerson } from "./TodoPerson";
import { TodoTick } from "./TodoTick";
import { useTeamPeople, type TeamPeople } from "@/hooks/useTeamPeople";
import { isOwnCaseMarked } from "@convex/lib/caseWhose";
import type { Id } from "@convex/_generated/dataModel";

/** The longest to-do typed here; a longer note is written under Notes. */
const TODO_INPUT_MAX = 120;

function newTodo(content: string, dueDate: string): NoteEntry {
  return { id: generateNoteId(), content, createdAt: Date.now(), status: "pending", priority: "medium", category: "follow-up", dueDate };
}

export function CaseTodos({
  caseId,
  caseData,
  mine,
  colleague = false,
  onUpdateNotes,
}: {
  caseId: string;
  caseData: TodoCase & Parameters<typeof todoOffers>[0] & Parameters<typeof isOwnCaseMarked>[0] & { notes?: NoteEntry[] };
  mine: boolean;
  /** Working on a firm's case as its colleague: its reminders are the account holder's to choose. */
  colleague?: boolean;
  onUpdateNotes: (notes: NoteEntry[]) => Promise<void>;
}): ReactNode {
  const [words, setWords] = useState("");
  const [day, setDay] = useState("");
  const [busy, setBusy] = useState(false);
  const found = useTeamPeople(caseId as Id<"cases">);
  // A case marked as the holder's own is theirs alone, so its to-dos are given to nobody.
  const team = isOwnCaseMarked(caseData) ? null : found;
  if (caseData.caseStatus === "closed") return null;

  const today = readerToday();
  const all = todosOf(caseData);
  const open = all.filter((t) => !t.done).sort((a, b) => a.day.localeCompare(b.day));
  const done = all.filter((t) => t.done).sort((a, b) => b.day.localeCompare(a.day));
  const offers = todoOffers(caseData, today);
  const notes = caseData.notes ?? [];
  const full = liveNotes(notes).length >= NOTES_PER_CASE_MAX;

  const add = async (content: string, dueDate: string) => {
    setBusy(true);
    try {
      await onUpdateNotes([...liveNotes(notes), newTodo(content, dueDate)]);
      setWords("");
      setDay("");
    } catch {
      // The page's own handler has said the save failed; the words stay typed.
    } finally {
      setBusy(false);
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (words.trim() && day && !full) void add(words.trim(), day);
  };

  return (
    <section aria-labelledby="case-todos" className="object">
      <div className="border-b border-border px-4 py-3 sm:px-5">
        <h2 id="case-todos" className={CARD_TITLE}>
          {mine ? "Your to-dos" : "To-dos"}
        </h2>
      </div>
      <div className="space-y-4 p-4 sm:p-5">
        {open.length > 0 ? <Rows caseId={caseId} todos={open} today={today} team={team} /> : null}
        {offers.length > 0 ? (
          <ul aria-label="Offered to-dos" className="space-y-2">
            {offers.map((o) => (
              <li key={o.words}>
                <Button type="button" variant="outline" className="h-auto min-h-11 w-full justify-start whitespace-normal py-2 text-left" disabled={busy || full} onClick={() => void add(o.words, o.day)}>
                  <span>
                    <span className="font-bold">Add:</span> <KeepWhole>{o.words}</KeepWhole>
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row sm:items-end [&>*]:min-w-0">
          <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
            {mine ? "What do you need to do?" : "What needs doing?"}
            <input className={cn(FIELD_BOX, "w-full font-normal")} value={words} maxLength={TODO_INPUT_MAX} onChange={(e) => setWords(e.target.value)} data-private />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Day
            <input type="date" className={cn(FIELD_BOX, "w-full min-w-0 font-normal sm:w-44")} value={day} onChange={(e) => setDay(e.target.value)} />
          </label>
          <Button type="submit" className="min-h-11" disabled={busy || full || !words.trim() || !day}>
            Add to-do
          </Button>
        </form>
        {open.length > 0 && !colleague ? <SavedFactAsk uses={["todoReminders"]} /> : null}
        {full ? <p className="text-sm text-muted-foreground">{notesLimitMessage(liveNotes(notes).length)}</p> : null}
        {done.length > 0 ? (
          <Fold name="done-todos" summary={`${done.length} done`}>
            <Rows caseId={caseId} todos={done} today={today} />
          </Fold>
        ) : null}
      </div>
    </section>
  );
}

function Rows({ caseId, todos, today, team }: { caseId: string; todos: readonly Todo[]; today: string; team?: TeamPeople | null }): ReactNode {
  return (
    <PagedList
      listClassName="divide-y divide-border"
      items={todos}
      noun="to-dos"
      label={todos[0]?.done ? "Done to-dos" : "To-dos"}
      render={(t) => {
        const late = !t.done && t.day < today;
        const days = daysBetween(t.day, today);
        return (
          <li key={t.noteId} className="flex flex-wrap items-center gap-2 py-1">
            <TodoTick caseId={caseId} noteId={t.noteId} words={t.words} done={t.done} />
            <span className="min-w-0 flex-1">
              <span className={cn("block break-words font-semibold", t.done && "text-muted-foreground line-through")} data-private>
                {t.words}
              </span>{" "}
              <span className={cn("block text-sm", late ? "font-semibold text-destructive-text" : "text-muted-foreground")}>
                {longDate(t.day) ?? t.day}
                {late ? `, ${days} ${days === 1 ? "day" : "days"} late` : null}
              </span>
            </span>
            {team ? (
              // On a phone it takes its own line under the words, in line with them.
              <div className="min-w-0 max-sm:w-full max-sm:pl-11">
                <TodoPerson caseId={caseId as Id<"cases">} noteId={t.noteId} assignedTo={t.assignedTo} team={team} />
              </div>
            ) : null}
          </li>
        );
      }}
    />
  );
}
