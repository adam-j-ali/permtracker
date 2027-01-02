"use client";

/**
 * One fact of a person's own case, wherever it's read and edited: how it's checked, saved and shown, the input it takes,
 * and how a step lists its facts. A saved fact stands beside a picture of what it is; one still missing is a small
 * button that adds it.
 */
import { useId, useState, type ReactNode } from "react";
import { useMutation } from "convex/react";
import { CaretDownIcon, PencilSimpleIcon, PlusIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { CASE_RECEIPT_FIELDS, type CaseReceiptField } from "@convex/lib/caseReceipts";
import { longDate, shortDate } from "@convex/lib/months";
import { NVC_NUMBER_ASK, isNvcCaseNumber, tidyNvcCaseNumber } from "@convex/lib/nvcNumber";
import { dollars } from "@convex/lib/offeredWage";
import type { CaseBasis } from "@convex/lib/perm/greenCard";
import { DolNumberFinder } from "@/components/forms/DolNumberFinder";
import { BoldPicture } from "@/components/ui/bold-picture";
import { Button, buttonVariants } from "@/components/ui/button";
import { KeepWhole } from "@/components/ui/keep-whole";
import { useOpenRoads, withOpenRoads, withoutOwnKinds } from "@/hooks/useOpenRoads";
import { plainError } from "@/lib/caseWriteErrors";
import { postNameFromSlug, useConsularPosts } from "@/lib/consular/useConsularPosts";
import { COUNTRY_OPTIONS, countryName } from "@/lib/countries";
import { factPicture } from "@/lib/dayPictures";
import { numberOf, NUMBER_LOOKS } from "@/lib/flagCaseNumber";
import { BASIS_CHOICES, choiceLabel, MY_CASE_CHOICES } from "@/lib/myCase/choices";
import { tileId, type MyCaseField } from "@/lib/myCase/fields";
import { useFillFromDol } from "@/lib/myCase/fillFromDol";
import { EB_CATEGORIES, EB_CATEGORY_LABELS, GREEN_CARD_PATH_LABELS, GREEN_CARD_PATHS } from "@/lib/perm";
import { FIELD_OFFICES, officeByCode, officePlace } from "@/lib/uscisOffices";
import { cn } from "@/lib/utils";
import { useUnsavedEdit } from "./UnsavedEdits";
import { AMOUNT_TEXT_MAX } from "@convex/lib/validation";

/** The look of every input a case's facts are typed in. */
export const CONTROL =
  "h-12 w-full min-w-0 border-2 border-input bg-card px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

export const RECEIPT_FIELDS = new Set<string>(CASE_RECEIPT_FIELDS.map((f) => f.field));

/** A value as typed, checked and tidied for its field; a sentence when it can't be saved. */
export function cleanValue(f: Pick<MyCaseField, "field" | "kind">, raw: string): { ok: true; value: string } | { ok: false; message: string } {
  const typed = raw.trim();
  if (!typed) return { ok: false, message: "Type a value first." };
  if (f.field === "nvcCaseNumber") {
    const tight = tidyNvcCaseNumber(typed);
    return isNvcCaseNumber(tight) ? { ok: true, value: tight } : { ok: false, message: NVC_NUMBER_ASK };
  }
  if (f.kind === "text") return typed.length <= 200 ? { ok: true, value: typed } : { ok: false, message: "That's longer than 200 characters." };
  // A count of days: a whole number no OPT exceeds (150 in all with a STEM extension, 8 CFR 214.2(f)(10)(ii)(E)).
  if (f.kind === "days") return /^\d{1,3}$/.test(typed) && Number(typed) <= 150 ? { ok: true, value: String(Number(typed)) } : { ok: false, message: "Type a whole number of days, from 0 to 150." };
  if (f.kind === "money") {
    const [whole = "", cents] = typed.replace(/^\$\s*/, "").split(".", 2);
    const groups = whole.split(",");
    const grouped = groups.length === 1 ? /^\d+$/.test(whole) : /^\d{1,3}$/.test(groups[0]!) && groups.slice(1).every((g) => /^\d{3}$/.test(g));
    const amount = grouped && (cents === undefined || /^\d{1,2}$/.test(cents)) && typed.split(".").length <= 2 ? Number(`${groups.join("")}.${cents ?? 0}`) : Number.NaN;
    return amount > 0 && amount < 100_000_000 ? { ok: true, value: String(amount) } : { ok: false, message: "Type the wage for a year in dollars, like 95,000." };
  }
  if (f.kind !== "number") return { ok: true, value: typed };
  if (RECEIPT_FIELDS.has(f.field) || f.field.endsWith("ReceiptNumber")) {
    const tight = typed.toUpperCase().replace(/[^A-Z0-9]/g, "");
    return /^[A-Z]{3}\d{10}$/.test(tight) ? { ok: true, value: tight } : { ok: false, message: "A USCIS receipt is three letters and ten digits, like IOE0000000000." };
  }
  const program = f.field === "pwdCaseNumber" ? "pwd" : "perm";
  const number = numberOf(program, typed);
  return number ? { ok: true, value: number } : { ok: false, message: NUMBER_LOOKS[program] };
}

/** How a saved value reads. */
export function shown(f: Pick<MyCaseField, "kind" | "value" | "reads"> & { field?: string }): string | null {
  if (!f.value) return null;
  if (f.reads) return f.reads;
  if (f.kind === "date") return longDate(f.value) ?? f.value;
  if (f.kind === "country") return countryName(f.value);
  if (f.kind === "category") return (EB_CATEGORY_LABELS as Record<string, string>)[f.value] ?? f.value;
  if (f.kind === "path") return f.value === "adjustment" ? "In the US (I-485)" : f.value === "consular" ? "Consular processing" : f.value;
  if (f.kind === "yesno") return f.value === "yes" ? "Yes" : "No";
  if (f.kind === "days") return `${f.value} ${f.value === "1" ? "day" : "days"}`;
  if (f.kind === "money") return dollars(Number(f.value));
  if (f.kind === "basis") return BASIS_CHOICES.find((b) => b.value === f.value)?.label ?? "Employment-based";
  if (f.kind === "office") {
    const office = officeByCode(f.value);
    return office ? officePlace(office) : f.value;
  }
  if (f.kind === "post") return postNameFromSlug(f.value);
  if (f.kind === "choice" && "field" in f) return choiceLabel(String(f.field), f.value);
  return f.value;
}

/**
 * The value the case's own update takes: a yes or no is a boolean, a wage a number; a removed employer or job title is an empty
 * string, since every case keeps those two fields; anything else removed is null.
 */
function forUpdate(f: Pick<MyCaseField, "field" | "kind">, saved: string | null): string | number | boolean | null {
  if (f.kind === "yesno") return saved === "yes";
  if (f.kind === "money") return saved === null ? null : Number(saved);
  if (saved === null && (f.field === "employerName" || f.field === "positionTitle")) return "";
  return saved;
}

/** Saving one field: the case's own update, then a new number's alert, as adding it anywhere else starts one. */
export function useSaveField(caseId: Id<"cases">) {
  const update = useMutation(api.cases.update);
  const setBasis = useMutation(api.myRoad.setBasis);
  const watchReceipt = useMutation(api.caseReceipts.watch);
  const watchPerm = useMutation(api.caseAlerts.watchMyCase);
  const fillFromDol = useFillFromDol();
  return async (f: Pick<MyCaseField, "field" | "kind" | "value">, next: string | null): Promise<{ error: string | null; alerted: boolean }> => {
    let saved: string | null = null;
    if (next !== null) {
      const clean = cleanValue(f, next);
      if (!clean.ok) return { error: clean.message, alerted: false };
      saved = clean.value;
    }
    try {
      if (f.kind === "basis") {
        const r = await setBasis({ basis: (saved ?? "employment") as CaseBasis, caseId });
        return { error: r.ok ? null : r.message, alerted: false };
      }
      // The older I-140 category follows the category; left behind, it would keep dating the case by one taken off it.
      const older = f.field === "ebCategory" && saved === null ? { i140Category: null } : {};
      await update({ id: caseId, [f.field]: forUpdate(f, saved), ...older } as Parameters<typeof update>[0]);
    } catch (e) {
      return { error: plainError(e, "That couldn't be saved just now. Try again in a minute."), alerted: false };
    }
    let alerted = false;
    if (saved && f.kind === "number" && saved !== f.value) {
      try {
        if (RECEIPT_FIELDS.has(f.field)) {
          const r = await watchReceipt({ caseId, field: f.field as CaseReceiptField });
          alerted = r.state === "on" || r.state === "pending";
        } else if (f.field === "caseNumber") {
          const r = await watchPerm({ caseNumber: saved });
          alerted = r.ok;
        }
        // DOL's record fills the step's dates and employer the moment its number is saved.
        if (f.field === "caseNumber" || f.field === "pwdCaseNumber") await fillFromDol(caseId, saved);
      } catch {
        /* the number is saved; its alert can be turned on from the number's own page */
      }
    }
    return { error: null, alerted };
  };
}

/** The field offices an I-485 can sit at: every USCIS office but the centers that decide on paper. */
const OFFICES_BY_NAME = [...FIELD_OFFICES].sort((a, b) => officePlace(a).localeCompare(officePlace(b)));

const YES_NO = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
] as const;

/** The consulates State lists, by name, stored as the post page's address segment (useConsularPosts). */
function PostSelect({ id, value, onChange, className, describedBy, autoFocus }: { id: string; value: string; onChange: (v: string) => void; className: string; describedBy: string; autoFocus: boolean }) {
  const { posts, failed } = useConsularPosts();
  const kept = value && !posts?.some((p) => p.slug === value) ? value : null;
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={className} aria-describedby={describedBy} autoFocus={autoFocus} aria-busy={posts === null && !failed}>
      <option value="">{failed ? "The list couldn't be read just now" : posts === null ? "Loading the consulates" : "Choose one"}</option>
      {kept ? <option value={kept}>{postNameFromSlug(kept)}</option> : null}
      {(posts ?? []).map((p) => (
        <option key={p.slug} value={p.slug}>
          {p.name}
        </option>
      ))}
    </select>
  );
}

/** The input a field takes: a date, a number, or one of its choices. Setup's questions use it too (WaitingSetup). */
export function FieldInput({
  f,
  id,
  value,
  onChange,
  describedBy,
  large = false,
  placeholder,
  autoFocus = false,
}: {
  f: Pick<MyCaseField, "kind" | "choices"> & { field?: string };
  id: string;
  value: string;
  onChange: (v: string) => void;
  describedBy: string;
  large?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const openRoads = useOpenRoads();
  const cls = cn(CONTROL, large && "h-14 text-lg");
  if (f.kind === "date") return <input id={id} type="date" value={value} onChange={(e) => onChange(e.target.value)} className={cn(cls, "min-w-0")} aria-describedby={describedBy} autoFocus={autoFocus} />;
  if (f.kind === "days")
    return (
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cls}
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={3}
        autoFocus={autoFocus}
        aria-describedby={describedBy}
      />
    );
  if (f.kind === "money")
    return <input id={id} value={value} onChange={(e) => onChange(e.target.value)} className={cls} inputMode="decimal" maxLength={AMOUNT_TEXT_MAX} placeholder="95,000" autoComplete="off" autoFocus={autoFocus} data-private aria-describedby={describedBy} />;
  if (f.kind === "text")
    return (
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cls}
        placeholder={placeholder}
        autoFocus={autoFocus}
        maxLength={200}
        data-private
        aria-describedby={describedBy}
      />
    );
  if (f.kind === "office")
    return (
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={cls} aria-describedby={describedBy} autoFocus={autoFocus}>
        <option value="">Choose one</option>
        {OFFICES_BY_NAME.map((o) => (
          <option key={o.code} value={o.code}>
            {officePlace(o)}
          </option>
        ))}
      </select>
    );
  if (f.kind === "post") return <PostSelect id={id} value={value} onChange={onChange} className={cls} describedBy={describedBy} autoFocus={autoFocus} />;
  if (f.kind === "choice" || f.kind === "yesno" || f.kind === "basis") {
    const choices = f.kind === "yesno" ? YES_NO : f.kind === "basis" ? withOpenRoads(BASIS_CHOICES, openRoads, (b) => b.value) : withoutOwnKinds(f.choices ?? MY_CASE_CHOICES[f.field ?? ""] ?? [], openRoads, value);
    return (
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={cls} aria-describedby={describedBy} autoFocus={autoFocus}>
        <option value="">Choose one</option>
        {choices.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
    );
  }
  if (f.kind === "number")
    return (
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(cls, "font-mono placeholder:text-muted-foreground")}
        placeholder={placeholder}
        autoFocus={autoFocus}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={64}
        data-private
        aria-describedby={describedBy}
      />
    );
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={cls} aria-describedby={describedBy} autoFocus={autoFocus}>
      <option value="">Choose one</option>
      {f.kind === "category"
        ? EB_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {EB_CATEGORY_LABELS[c]}
            </option>
          ))
        : f.kind === "path"
          ? GREEN_CARD_PATHS.map((p) => (
              <option key={p} value={p}>
                {GREEN_CARD_PATH_LABELS[p]}
              </option>
            ))
          : COUNTRY_OPTIONS.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
    </select>
  );
}

/** Back to where a field was opened from, by its id (tileId), once its editor is gone. */
export function refocus(id: string) {
  requestAnimationFrame(() => document.getElementById(id)?.focus());
}

/** A field opened in place: its input, Save, Cancel and, when set, Remove. */
export function FieldEditor({ caseId, f, onDone: close, inRow = false }: { caseId: Id<"cases">; f: MyCaseField; onDone: () => void; /** Inside a list that already has its box. */ inRow?: boolean }) {
  const onDone = () => {
    close();
    refocus(tileId(f.field));
  };
  const save = useSaveField(caseId);
  const inputId = useId();
  const noteId = useId();
  const [draft, setDraft] = useState(f.value ?? "");
  useUnsavedEdit(draft !== (f.value ?? ""));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const run = async (next: string | null) => {
    setBusy(true);
    setNote(null);
    const { error } = await save(f, next);
    setBusy(false);
    if (error) setNote(error);
    else onDone();
  };
  return (
    <form
      className={cn("col-span-full bg-card p-4", inRow ? "sm:px-5" : "border-2 border-foreground")}
      onKeyDown={(e) => {
        if (e.key === "Escape") onDone();
      }}
      onSubmit={(e) => {
        e.preventDefault();
        void run(draft);
      }}
    >
      <label htmlFor={inputId} className="block text-sm font-semibold">
        <KeepWhole>{f.label}</KeepWhole>
      </label>{" "}
      <div className="mt-1">
        <FieldInput f={f} id={inputId} value={draft} onChange={setDraft} describedBy={noteId} autoFocus />
      </div>{" "}
      {f.findBy && !draft ? (
        <div className="mt-2">
          <DolNumberFinder {...f.findBy} onPick={setDraft} />
        </div>
      ) : null}{" "}
      <p id={noteId} role="status" className={cn("text-sm font-semibold text-data-warn-ink", note ? "mt-2" : "sr-only")}>
        {note ?? ""}
      </p>{" "}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" loading={busy} className="min-h-11">
          Save
        </Button>{" "}
        <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={onDone} disabled={busy}>
          Cancel
        </Button>{" "}
        {f.value && f.kind !== "yesno" && f.kind !== "basis" ? (
          <Button type="button" variant="ghost" size="sm" className="ml-auto min-h-11 text-data-bad-ink" onClick={() => void run(null)} disabled={busy}>
            Remove
          </Button>
        ) : null}
      </div>
    </form>
  );
}

/** A saved fact beside a picture of what it is, or, missing, the button that adds it. Either opens its editor. */
export function Tile({ f, note = null, onOpen }: { f: MyCaseField; /** What a date's place is: "in 12 days", "day 57". */ note?: string | null; onOpen: () => void }) {
  if (!f.value)
    return (
      <button type="button" id={tileId(f.field)} onClick={onOpen} className={buttonVariants({ variant: "outline", size: "sm", className: "min-h-11 max-w-full justify-self-start whitespace-normal text-left" })}>
        <PlusIcon weight="bold" aria-hidden="true" />
        <span>
          <span className="sr-only">Add </span>
          <KeepWhole>{f.label}</KeepWhole>
        </span>
      </button>
    );
  return (
    <button
      type="button"
      id={tileId(f.field)}
      onClick={onOpen}
      className="group/fact flex min-h-14 w-full items-center gap-3 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      <BoldPicture name={factPicture(f)} flat className="w-11 shrink-0 border-2 border-foreground p-0.5" />{" "}
      <span className="min-w-0 leading-snug">
        <span className="flex items-center gap-1.5 text-soft">
          <span>
            <span className="sr-only">Change </span>
            <KeepWhole>{f.label}</KeepWhole>
          </span>
          <PencilSimpleIcon className="size-4 shrink-0 transition-colors group-hover/fact:text-foreground motion-reduce:transition-none" weight="bold" aria-hidden="true" />
        </span>{" "}
        <span
          className={cn("block break-words font-bold underline-offset-4 group-hover/fact:underline", f.kind === "number" && "font-mono")}
          // A number, a wage or a name (a receipt, an employer) is the person's own: the privacy mask blurs it.
          data-private={f.kind === "number" || f.kind === "text" || f.kind === "money" || f.personal || undefined}
        >
          {f.kind === "date" ? (shortDate(f.value) ?? f.value) : shown(f)}
        </span>{" "}
        {note ? <span className="block text-soft">{note}</span> : null}
      </span>
    </button>
  );
}

/** How many missing facts a step offers at once: the rest wait behind one button, so a step is never a run of blanks. */
const ADDS_SHOWN = 4;

/** A step's facts: the saved ones side by side, then a small button for each one still missing, each opened in place. */
export function Facts({ caseId, of, fields, open, onOpen, onClose, noteOf, edit, className }: { caseId: Id<"cases">; /** What they belong to, for a screen reader: "Wage request". */ of: string; fields: readonly MyCaseField[]; open: string | null; onOpen: (field: string) => void; onClose: () => void; noteOf?: (f: MyCaseField) => string | null; /** The box a fact is changed in, where a case's facts save by other rules than the road's. */ edit?: (f: MyCaseField, onDone: () => void) => ReactNode; className?: string }) {
  const [more, setMore] = useState(false);
  const listId = useId();
  const saved = fields.filter((f) => f.value);
  const missing = fields.filter((f) => !f.value);
  // One left over is as easily shown as counted.
  const cut = missing.length > ADDS_SHOWN + 1 ? ADDS_SHOWN : missing.length;
  const rest = missing.length - cut;
  const all = more || missing.slice(cut).some((f) => f.field === open);
  const editing = missing.find((f) => f.field === open);
  if (fields.length === 0) return null;
  const box = edit ?? ((f: MyCaseField, onDone: () => void) => <FieldEditor key={f.field} caseId={caseId} f={f} onDone={onDone} />);
  return (
    <div className={cn("space-y-3", className)}>
      {saved.length > 0 ? (
        <div className="grid grid-cols-1 gap-x-6 gap-y-2 min-[560px]:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
          {saved.map((f) => (open === f.field ? box(f, onClose) : <Tile key={f.field} f={f} note={noteOf?.(f)} onOpen={() => onOpen(f.field)} />))}
        </div>
      ) : null}{" "}
      {missing.length > 0 ? (
        <div id={listId} className="flex flex-wrap gap-2">
          {(all ? missing : missing.slice(0, cut)).filter((f) => f !== editing).map((f) => (
            <Tile key={f.field} f={f} onOpen={() => onOpen(f.field)} />
          ))}{" "}
          {rest > 0 ? (
            <button type="button" aria-expanded={all} aria-controls={listId} onClick={() => setMore(!all)} className="link inline-flex min-h-11 items-center gap-1.5 px-1 text-base font-semibold">
              {all ? "Show fewer" : `${rest} more to add`}
              <span className="sr-only">{`: ${of}`}</span>
              <CaretDownIcon className="fold-caret size-4" weight="bold" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      ) : null}{" "}
      {editing ? (
        <div className="max-w-md">
          {box(editing, onClose)}
        </div>
      ) : null}
    </div>
  );
}
