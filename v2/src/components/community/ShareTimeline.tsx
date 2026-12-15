"use client";

import { useEffect, useId, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { CaretRightIcon, CheckIcon, ImageSquareIcon, WarningIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { keepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { PERM_CASE, mergeIntoTimeline, validateTimeline, type TimelineInput, type TimelineStatus } from "@/lib/communityTimeline";
import { SITE_URL } from "@/lib/constants/site";
import type { TimelineRoad } from "@/lib/caseTimelinePrefill";

import { TimelineFormFields } from "./TimelineFormFields";
import { TimelineStanding } from "./TimelineStanding";
import {
  adoptKey,
  canShare,
  forgetKey,
  isEditKey,
  loadMine,
  newKey,
  ownKey,
  rememberKey,
  removeTimeline,
  saveTimeline,
  statusNote,
} from "./timelineClient";

/**
 * Share your own dates, from a USCIS office's page or the timelines page. No account and no case number needed:
 * the short form is the office, four dates, a category and a country, with the rest behind one fold.
 *
 * - `office` prefills the office (USCIS's code) on that office's page; the person can change it.
 * - A saved timeline that passes the automatic checks shows and counts at once (TIMELINE_AUTO_COUNT); one they flag waits
 *   for a review, and the form says which the moment it's saved.
 * - A returning author's form stays folded under "Your timeline", with its status above the fold.
 * - After saving: a link to copy for the page's list, and the edit code, which opens the same timeline on
 *   another device. The code is the browser's key. It's shown only on request and never put in an address.
 *
 * - Once saved, "Make a picture" draws the timeline as a picture per form to save or share (TimelinePicturePanel,
 *   loaded only on that tap). `picture={false}` leaves it out where the page already makes one (the account reader).
 * - `consent` asks a separate yes before a save carries what `prefill` brought from a person's USCIS account (plan M,
 *   from USCIS's account terms and the developer portal's affidavit: active consent, deletion, no sale). It starts
 *   unticked, says what's kept and how to delete it, starts unticked again for each new reading, and Save sends
 *   nothing until it's ticked. It's this form's own save, never a second way in.
 *
 * Renders nothing when the build has no backend to post to.
 */

const TimelinePicturePanel = dynamic(() => import("./TimelinePicturePanel").then((m) => m.TimelinePicturePanel), {
  ssr: false,
  loading: () => <p className="text-base">Making the picture</p>,
});

type State = { kind: "idle" } | { kind: "sending" } | { kind: "done" | "refused"; message: string };

const copy = async (text: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
};

export function ShareTimeline({
  id = "share",
  office,
  sharePath,
  shareLabel,
  progress,
  prefill = null,
  road = null,
  picture = true,
  consent = null,
  className,
}: {
  /** The form's anchor: "share" on most pages; a page with two forms gives the second its own (ids are global). */
  id?: string;
  /** USCIS's code for the office whose page this is; prefilled in the form. */
  office?: string;
  /** The page whose list this timeline joins, for the copy-link button ("/i485-by-field-office/hartford-connecticut#timelines"). */
  sharePath: string;
  /** "Hartford's timelines": what the copied link leads to. */
  shareLabel: string;
  /** How many have shared and how many more open the list (lib `shareProgress`), shown above the fold. */
  progress?: string;
  /**
   * What the account reader found, merged into the form (the person's own answers stay) and the form opened.
   * Nothing is sent until they press Save.
   */
  prefill?: TimelineInput | null;
  /**
   * The saved case's own road (a case's page): the form starts on its path and shows only that road's boxes and its
   * basis's categories. Null on the public pages, where the person picks.
   */
  road?: TimelineRoad | null;
  /** Offer "Make a picture" once the timeline is saved. */
  picture?: boolean;
  /**
   * The yes a save of `prefill` needs first: the box's words and the line under it (what's kept, how to delete it).
   * Unticked to start, and again for each new `prefill`.
   */
  consent?: { label: string; note: string } | null;
  className?: string;
}) {
  const uid = useId();
  // A case's own path starts the form, so its answers merged in never sit under the other path's boxes.
  const startRoute = road?.route ?? "adjustment";
  const empty = useMemo<TimelineInput>(
    () => ({ route: startRoute, public: false, ...(office ? { fieldOffice: office } : {}) }),
    [office, startRoute],
  );
  const [form, setForm] = useState<TimelineInput>(empty);
  const [caseNumber, setCaseNumber] = useState("");
  const [key, setKey] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [status, setStatus] = useState<TimelineStatus | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<State>({ kind: "idle" });
  const [copied, setCopied] = useState<"link" | "code" | null>(null);
  const [code, setCode] = useState("");
  const [codeNote, setCodeNote] = useState("");
  const [pictureOpen, setPictureOpen] = useState(false);
  // When the reader's save box was ticked, null while it isn't: the save sends it, and the row keeps it with the
  // policy version (communityTimelines.save).
  const [tickedAt, setTickedAt] = useState<number | null>(null);
  const consented = tickedAt !== null;
  // The yes is asked only while the form holds a reading to save.
  const asked = prefill !== null ? consent : null;
  // Known at build time on both sides (NEXT_PUBLIC_CONVEX_URL), so the server draws the form too: on the timelines
  // page it sits under the lede, and a form that appeared only after the scripts ran pushed the figures down.
  const [usable] = useState(canShare);

  const adopt = async (k: string, fromCode: boolean) => {
    setLoading(true);
    const mine = await loadMine(k);
    setLoading(false);
    if (!mine) {
      if (fromCode) setCodeNote("That code doesn't open a timeline. Check that all of it was copied.");
      return;
    }
    if (fromCode) adoptKey(k);
    setKey(k);
    setSaved(true);
    setStatus(mine.status);
    // A saved timeline loads after the form drew: what the reader found joins it rather than being lost.
    const loaded = { ...empty, ...mine.input };
    setForm(prefill ? mergeIntoTimeline(loaded, prefill) : loaded);
    setCaseNumber(mine.caseNumber ?? "");
    // A returning author's form stays folded, so the page's own figures stay in view; a pasted code opens it.
    if (fromCode) setOpen(true);
    setCode("");
    setCodeNote("");
  };

  useEffect(() => {
    if (window.location.hash === `#${id}`) setOpen(true);
    const k = ownKey();
    if (k) void adopt(k, false);
    // Runs once: the key is this browser's, whatever page the form sits on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!prefill) return;
    // A new reading arrives as a prop and fills the form once, and its yes is asked afresh.
    setForm((f) => mergeIntoTimeline(f, prefill));
    setTickedAt(null);
    setOpen(true);
  }, [prefill]);

  const check = useMemo(() => validateTimeline(form), [form]);
  if (!usable) return null;

  const set = <K extends keyof TimelineInput>(k: K, v: TimelineInput[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (state.kind !== "sending") setState({ kind: "idle" });
  };

  async function save(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (state.kind === "sending") return;
    if (asked !== null && !consented) {
      setState({ kind: "refused", message: "Tick the box above Save to keep the updates from your USCIS account. Until you do, nothing is sent." });
      return;
    }
    if (!check.ok) {
      setState({ kind: "refused", message: check.message });
      return;
    }
    const typed = caseNumber.trim().toUpperCase();
    if (typed !== "" && !PERM_CASE.test(typed)) {
      setState({ kind: "refused", message: "That isn't a PERM case number. Leave the box empty if the case has none." });
      return;
    }
    const k = key ?? newKey();
    setState({ kind: "sending" });
    const reply = await saveTimeline(k, typed || null, form, asked !== null && tickedAt !== null ? tickedAt : undefined);
    if (reply.ok) {
      rememberKey(k, typed || null);
      setKey(k);
      setSaved(true);
      setStatus(reply.status);
    }
    setState({ kind: reply.ok ? "done" : "refused", message: reply.message });
  }

  async function remove() {
    if (!key || state.kind === "sending") return;
    setState({ kind: "sending" });
    const reply = await removeTimeline(key);
    if (reply.ok) {
      forgetKey(key);
      setKey(null);
      setSaved(false);
      setStatus(undefined);
      setForm(empty);
      setCaseNumber("");
    }
    setState({ kind: reply.ok ? "done" : "refused", message: reply.message });
  }

  async function openWithCode(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const k = code.trim().toLowerCase();
    if (!isEditKey(k)) {
      setCodeNote("An edit code is 64 letters and digits. Check that all of it was copied.");
      return;
    }
    await adopt(k, true);
  }

  const flash = (what: "link" | "code", ok: boolean) => {
    if (!ok) return;
    setCopied(what);
    window.setTimeout(() => setCopied(null), 2000);
  };
  const note = saved ? statusNote(status) : null;

  return (
    <div id={id} className={className}>
      {/* Above the fold, so a returning author reads where their timeline stands without opening it. */}
      {note ? (
        <p role="status" className="mb-3 border-2 border-border bg-soft-wait p-3 text-base">
          {note}
        </p>
      ) : null}
      {progress && !saved ? <p className="mb-2 text-sm text-muted-foreground">{progress}</p> : null}
      <details className="group border-t-2 border-border" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
        <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-lg font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <CaretRightIcon className="size-4 shrink-0 transition-transform group-open:rotate-90" weight="bold" aria-hidden="true" />{" "}
          {saved ? "Your timeline" : loading ? "Loading your timeline…" : "Add your dates"}
        </summary>

        <form onSubmit={save} aria-label="Your timeline" className="mt-4 space-y-6" noValidate>
          <TimelineFormFields
            uid={uid}
            variant="open"
            form={form}
            set={set}
            caseNumber={caseNumber}
            onCaseNumber={setCaseNumber}
            road={road}
            steps={{
              saved,
              beforeFinish: asked !== null ? (
                <div className="border-2 border-border bg-background p-4">
              <label className="flex min-h-11 items-start gap-3 text-base">
                <input
                  type="checkbox"
                  className="mt-1 size-5 shrink-0 accent-primary"
                  checked={consented}
                  aria-describedby={`${uid}-consent-note`}
                  onChange={(e) => {
                    setTickedAt(e.target.checked ? Date.now() : null);
                    if (state.kind !== "sending") setState({ kind: "idle" });
                  }}
                />{" "}
                <b className="font-semibold">{keepWhole(asked.label)}</b>
              </label>{" "}
              <p id={`${uid}-consent-note`} className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {keepWhole(asked.note)}
              </p>
            </div>
              ) : null,
              finish: (
                <>
                  <Button type="submit" loading={state.kind === "sending"}>
              {saved ? "Save changes" : "Save my timeline"}
            </Button>{" "}
            {saved ? (
              <Button type="button" variant="ghost" onClick={remove} disabled={state.kind === "sending"}>
                Remove my timeline
              </Button>
            ) : null}
                </>
              ),
            }}
          />{" "}
          {state.kind === "done" ? (
            <p role="status" className="flex items-start gap-2 text-base">
              <CheckIcon size={18} weight="bold" className="mt-1 shrink-0 text-primary-text" aria-hidden="true" /> {state.message}
            </p>
          ) : state.kind === "refused" ? (
            <p role="alert" className="flex items-start gap-2 text-base">
              <WarningIcon size={18} weight="bold" className="mt-1 shrink-0" aria-hidden="true" /> {state.message}
            </p>
          ) : null}
        </form>

        {saved && key ? (
          <div className="mt-6 flex flex-wrap items-center gap-3 border-t-2 border-border pt-4">
            <Button type="button" variant="outline" onClick={async () => flash("link", await copy(`${SITE_URL}${sharePath}`))}>
              {copied === "link" ? "Link copied" : `Copy the link to ${shareLabel}`}
            </Button>{" "}
            <Button type="button" variant="outline" className="ph-no-capture" onClick={async () => flash("code", await copy(key))}>
              {copied === "code" ? "Edit code copied" : "Copy my edit code"}
            </Button>{" "}
            <p className="basis-full text-sm leading-relaxed text-muted-foreground">
              The edit code opens this timeline on another phone or computer. Anyone who has it can change or remove the timeline, so keep it
              to yourself.
            </p>
          </div>
        ) : (
          <form onSubmit={openWithCode} className="mt-6 border-t-2 border-border pt-4" noValidate>
            <Label htmlFor={`${uid}-code`}>Saved one on another device? Paste its edit code</Label>
            <div className="mt-1.5 flex flex-wrap gap-3">
              <Input
                id={`${uid}-code`}
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  setCodeNote("");
                }}
                autoComplete="off"
                spellCheck={false}
                className="ph-no-capture min-w-0 flex-1 basis-64 font-mono"
                aria-describedby={codeNote ? `${uid}-code-note` : undefined}
              />{" "}
              <Button type="submit" variant="outline" loading={loading}>
                Open it
              </Button>
            </div>
            {codeNote ? (
              <p id={`${uid}-code-note`} role="alert" className="mt-2 text-base">
                {codeNote}
              </p>
            ) : null}
          </form>
        )}
      </details>
      {saved ? <TimelineStanding form={form as unknown as Record<string, unknown>} /> : null}{" "}
      {saved && picture ? (
        <div className="mt-4">
          {pictureOpen ? (
            <TimelinePicturePanel form={form} />
          ) : (
            <Button type="button" variant="outline" onClick={() => setPictureOpen(true)}>
              <ImageSquareIcon size={18} weight="bold" aria-hidden="true" /> Make a picture
            </Button>
          )}
        </div>
      ) : null}
    </div>
  );
}
