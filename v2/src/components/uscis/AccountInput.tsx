"use client";

import { useId, useRef, useState } from "react";
import { ClipboardTextIcon, FileTextIcon, UploadSimpleIcon, WarningIcon, XIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { easternDay } from "@/lib/time";
import { cn } from "@/lib/utils";
import { PASTE_PROBLEM_LINE, type PasteSource, MAX_SOURCE } from "@/lib/uscis/pastedAnswers";
import { MAX_FILES, readPastedFiles, shownName } from "@/lib/uscis/pastedFiles";
import type { PasteReading } from "@/lib/uscis/pastedInput";
import { CharLimit } from "@/components/ui/char-limit";

/**
 * The one way in for what a USCIS account shows: paste it, choose files, or drop them, in any mix and any number. Every
 * door that takes it (the public reader, the app's cases, a firm's client list) uses this box, so each takes the same
 * things and says the same thing when one can't be read.
 *
 * Nothing here sends or stores anything: the text goes to `onSources`, in this tab, and the box is marked so analytics
 * never records it.
 */
export interface AccountInputProps {
  sources: readonly PasteSource[];
  onSources: (sources: PasteSource[]) => void;
  /** What couldn't be read, from the reading made of `sources`. */
  problems: PasteReading["problems"];
  label?: string;
  hint: React.ReactNode;
  rows?: number;
}

export function AccountInput({ sources, onSources, problems, label = "Paste what your USCIS account shows", hint, rows = 6 }: AccountInputProps) {
  const uid = useId();
  const [over, setOver] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const dragDepth = useRef(0);
  const typed = sources.find((s) => s.name === null)?.text ?? "";
  const files = sources.filter((s) => s.name !== null);

  const pasteBox = useRef<HTMLTextAreaElement>(null);
  const setTyped = (text: string) => onSources([...(text === "" ? [] : [{ name: null, text }]), ...files]);
  const take = async (list: FileList | null) => {
    const chosen = Array.from(list ?? []);
    if (chosen.length === 0) return;
    const read = await readPastedFiles(chosen, easternDay());
    // The same file chosen again replaces its earlier copy.
    const kept = files.filter((f) => !read.some((r) => r.name === f.name));
    const all = [...kept, ...read].slice(0, MAX_FILES);
    setNote(kept.length + chosen.length > MAX_FILES ? `The first ${MAX_FILES} files were read. Do the rest in another go.` : null);
    onSources([...(typed === "" ? [] : [{ name: null, text: typed }]), ...all]);
  };

  /** What the person last copied goes into the box. Where the browser says no, the box takes the cursor instead. */
  const pasteCopied = async () => {
    const text = await navigator.clipboard.readText().catch(() => "");
    if (text.trim() !== "") {
      setNote(null);
      setTyped(typed === "" ? text : `${typed}\n${text}`);
    } else {
      setNote("Your browser didn't hand over what you copied. Press and hold in the box, then choose Paste.");
      pasteBox.current?.focus();
    }
  };

  return (
    <div
      className="ph-no-capture"
      data-ph-no-capture
      onDragEnter={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        dragDepth.current += 1;
        setOver(true);
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setOver(false);
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        dragDepth.current = 0;
        setOver(false);
        if (e.dataTransfer.files.length === 0) return;
        e.preventDefault();
        void take(e.dataTransfer.files);
      }}
    >
      <Label htmlFor={`${uid}-paste`} className="text-base font-semibold">
        {label}
      </Label>{" "}
      <CharLimit max={MAX_SOURCE}>
        <textarea
          ref={pasteBox}
          id={`${uid}-paste`}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onPaste={(e) => {
            if (e.clipboardData.files.length === 0 || e.clipboardData.types.includes("text/plain")) return;
            e.preventDefault();
            void take(e.clipboardData.files);
          }}
          rows={rows}
          autoComplete="off"
          spellCheck={false}
          aria-describedby={`${uid}-hint`}
          className={cn(
            "ph-no-capture mt-2 block w-full min-w-0 border-2 border-input bg-card p-3 font-mono text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            over && "border-data-info bg-soft-info",
          )}
          placeholder={'{"data":{"receiptNumber": ...}}\nor lines like: I-485  FTA0  06/01/2026'}
        />
      </CharLimit>{" "}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button type="button" variant="outline" className="min-h-11 text-base" onClick={() => void pasteCopied()}>
          <ClipboardTextIcon className="size-5" weight="bold" aria-hidden="true" />
          Paste what I copied
        </Button>{" "}
        <label
          htmlFor={`${uid}-files`}
          className="inline-flex min-h-11 cursor-pointer items-center gap-2 border-2 border-foreground bg-card px-4 text-base font-semibold hover:bg-tint has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2"
        >
          <UploadSimpleIcon className="size-5" weight="bold" aria-hidden="true" />
          Choose files
          <input
            id={`${uid}-files`}
            type="file"
            multiple
            className="sr-only"
            onChange={(e) => {
              void take(e.target.files).finally(() => {
                e.target.value = "";
              });
            }}
          />
        </label>{" "}
        <span className="hidden text-sm text-muted-foreground sm:inline">or drop them on the box. One case or many, in any mix.</span>{" "}
        <span className="text-sm text-muted-foreground sm:hidden">One case or many, in any mix.</span>
      </div>{" "}
      {files.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Files chosen">
          {files.map((f) => (
            <li key={f.name} className="inline-flex max-w-full items-center gap-2 border-2 border-border bg-card pl-3 text-sm">
              <FileTextIcon className="size-4 shrink-0" weight="bold" aria-hidden="true" />
              <span className="truncate">{shownName(f.name!)}</span>{" "}
              <button
                type="button"
                aria-label={`Remove ${shownName(f.name!)}`}
                className="flex size-11 shrink-0 items-center justify-center hover:bg-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => onSources(sources.filter((s) => s !== f))}
              >
                <XIcon className="size-4" weight="bold" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div id={`${uid}-hint`} className="mt-3 text-sm text-muted-foreground">
        {hint}
      </div>{" "}
      <div role="status" aria-live="polite">
        {[...problems.map((p) => (p.name ? `${shownName(p.name)}: ${PASTE_PROBLEM_LINE[p.problem]}` : PASTE_PROBLEM_LINE[p.problem])), ...(note ? [note] : [])].map((line) => (
          <p key={line} className="mt-3 flex items-start gap-2 border-l-4 border-data-warn bg-tint px-3 py-2 text-base">
            <WarningIcon className="mt-1 size-4 shrink-0" weight="bold" aria-hidden="true" />
            <span className="min-w-0 break-words">{line}</span>
          </p>
        ))}
      </div>
    </div>
  );
}
