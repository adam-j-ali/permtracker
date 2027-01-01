"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { IntentLink } from "@/components/ui/intent-link";
import { CheckIcon, ImageSquareIcon, WarningIcon, CaretDownIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { keepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import {
  PERM_CASE,
  forItsGroup,
  isPermCategory,
  mergeIntoTimeline,
  updatesToAdd,
  validateTimeline,
  withoutStrayDetails,
  withoutUpdates,
  type AccountEvent,
  type TimelineInput,
  type TimelineStatus,
} from "@/lib/communityTimeline";
import { SITE_URL } from "@/lib/constants/site";
import { cn } from "@/lib/utils";
import { shortDate } from "@convex/lib/months";
import { FORM_TIMELINES, formTimeline, openForms, type FormTimelineId } from "@convex/lib/formTimeline";
import { ASYLUM_TIMELINES_OPEN } from "@convex/lib/asylumTimeline";
import { roadFromParam, type TimelineRoad } from "@convex/lib/timelineShareRoads";

import { ASYLUM_REPORTED_HREF } from "@/components/uscis/AsylumWaits";
import { TimelineQuestions } from "./TimelineQuestions";
import { TimelineStanding } from "./TimelineStanding";
import { SHARE_BOX, SHARE_HEADING } from "./shareHeading";
import { adoptKey, canShare, forgetKey, rememberKey, removeTimeline, rowSaid, saveTimeline, loadMine, statusNote, type Mine, EDIT_KEY_TEXT_MAX } from "./timelineClient";
import { APART_KINDS, caseKey, isEditKey, kindKey, kindOf, ownKey, type TimelineKind } from "./timelineKeys";
import { randomHexKey } from "@convex/lib/bytes";

/**
 * THE share form: every way to share a timeline (a USCIS office's page, the timelines page, a PERM case's page, a
 * saved case in the app, the USCIS account reader, a link from an alert or Telegram) is this component, with one save
 * (timelineClient's saveTimeline, convex/http.ts "/timeline/save"). No account and no case number needed. It asks one
 * question a screen (TimelineQuestions): the road first, then each step's day in the road's order, each one skippable.
 *
 * - `road` shows one road's boxes (convex/lib/timelineShareRoads.ts). Without it, a link's `?road=` value sets it, read
 *   in the browser so the page stays prerendered; the link carries the road kind alone.
 * - `caseNumber` ties the timeline to one PERM case (that case's page): the number isn't asked, DOL's own dates for it
 *   show once saved, and a timeline this browser saved for another case stays where it is.
 *
 * - `office` prefills the office (USCIS's code) on that office's page; the person can change it.
 * - A saved timeline that passes the automatic checks shows and counts at once (TIMELINE_AUTO_COUNT); one they flag waits
 *   for a review, and the form says which the moment it's saved.
 * - A returning author's form stays folded under "Your timeline", with its status above the fold; opened, it shows
 *   their answers on the last screen, each with a way back to its question.
 * - After saving: a link to copy for the page's list, and the edit code, which opens the same timeline on
 *   another device. The code is the browser's key. It's shown only on request and never put in an address.
 *
 * - Once saved, "Make a picture" draws the timeline as a picture per form to save or share (TimelinePicturePanel,
 *   loaded only on that tap). `picture={false}` leaves it out where the page already makes one (the account reader).
 * - `consent` asks a separate yes before a save carries what `prefill` brought from a person's USCIS account (plan M,
 *   from USCIS's account terms and the developer portal's affidavit: active consent, deletion, no sale). It starts
 *   unticked, says what's kept and how to delete it, starts unticked again for each new reading, and Save sends
 *   nothing until it's ticked. It's this form's own save, never a second way in.
 * - `accountUpdates` are what our extension saved from the person's USCIS account. A box, unticked to start, copies each
 *   one's day, form and code into the form, and unticking takes them out; the save itself is the ordinary one.
 *
 * - `asylum` offers an asylum timeline beside a job and family, once ASYLUM_TIMELINES_OPEN is on. It's kept under a key
 *   of its own, so a person can have both kinds: picking the other kind opens the one this browser saved, and a save
 *   never writes over it. An asylum timeline is never listed: it links the totals it counts in where another copies its
 *   link, and has no standing and no picture.
 * - The same choice offers each form that can be shared on its own (`openForms`), each under its own key. A `road` whose
 *   basis is one of these kinds (that form's own page, a person's own asylum case) holds that kind alone.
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

/** Each kind as a refusal names it, after its article. */
type KindWords = readonly [article: string, name: string];
const KIND_WORDS: Readonly<Record<TimelineKind, KindWords>> = {
  "green-card": ["a", "green card"],
  asylum: ["an", "asylum"],
  // A form goes by its number, TPS and DACA by their names, each after the article its own entry gives it.
  ...(Object.fromEntries(
    FORM_TIMELINES.map((f): [string, KindWords] => [f.id, [f.one.startsWith("an ") ? "an" : "a", f.label.startsWith("Form ") ? f.form : f.label.split(" ")[0]!]]),
  ) as Record<FormTimelineId, KindWords>),
};

/** One list for every form that offers none. */
const NO_UPDATES: readonly AccountEvent[] = [];

const fullDay = (iso: string) => shortDate(iso) ?? iso;

/**
 * A form with `prefill` in it. A reading or a case fills only what the person hasn't answered; an asylum case's answers are
 * ones they ticked one by one, so those take the place of an older answer.
 */
const filledWith = (form: TimelineInput, prefill: TimelineInput): TimelineInput =>
  kindOf(prefill.category) === "asylum" ? { ...form, ...prefill } : mergeIntoTimeline(form, prefill);

export function ShareTimeline({
  id = "share",
  opensOn,
  office,
  sharePath,
  shareLabel,
  progress,
  prefill = null,
  road: givenRoad = null,
  asylum: asylumAsked = false,
  caseNumber: fixedCase,
  onSaved,
  picture = true,
  consent = null,
  accountUpdates = NO_UPDATES,
  startsOpen = false,
  className,
}: {
  /** The form's anchor: "share" on most pages; a page with two forms gives the second its own (ids are global). */
  id?: string;
  /** The address anchor that opens the form, when it isn't `id` (a section's own id, an alert email's link). */
  opensOn?: string;
  /** A PERM case's page: the case this timeline is tied to. Not asked, and a timeline for another case isn't opened. */
  caseNumber?: string;
  /** After a save or a removal, for a page that shows counts of its own. */
  onSaved?: () => void;
  /** USCIS's code for the office whose page this is; prefilled in the form. */
  office?: string;
  /** The page whose list this timeline joins, for the copy-link button ("/i485-by-field-office/hartford-connecticut#timelines"). */
  sharePath: string;
  /** "Hartford's timelines": what the copied link leads to. */
  shareLabel: string;
  /** How many have shared and how many more open the list (lib `shareProgress`), shown above the fold; green card timelines only. */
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
  /** Offer every other kind of timeline too (asylum, and each form shared on its own), each while it's open: a page about every kind of timeline, never a case's page or the account reader. */
  asylum?: boolean;
  /** Offer "Make a picture" once the timeline is saved. */
  picture?: boolean;
  /**
   * The yes a save of `prefill` needs first: the box's words and the line under it (what's kept, how to delete it).
   * Unticked to start, and again for each new `prefill`.
   */
  consent?: { label: string; note: string } | null;
  /** The updates the extension saved for this case (convex/uscisAccountReads.ts `forTimeline`), offered behind a box. */
  accountUpdates?: readonly AccountEvent[];
  /** Open from the start, with the keyboard on its heading: the person pressed the same heading to load it (ShareTimelineOnTap). */
  startsOpen?: boolean;
  className?: string;
}) {
  const uid = useId();
  const offersAsylum = asylumAsked && ASYLUM_TIMELINES_OPEN;
  // The one kind a form holds when its page names it: that form's own page, or a person's own asylum case.
  const onlyKind =
    openForms().find((f) => f.id === givenRoad?.basis)?.id ?? (ASYLUM_TIMELINES_OPEN && givenRoad?.basis === "asylum" ? "asylum" : null);
  const forms = asylumAsked ? openForms() : [];
  const offers = (k: TimelineKind): boolean =>
    onlyKind ? k === onlyKind : k === "green-card" || (k === "asylum" ? offersAsylum : forms.some((f) => f.id === k));
  // A link's road (`?road=`), read once in the browser, stands in for a page that names none.
  const [linkRoad, setLinkRoad] = useState<TimelineRoad | null>(null);
  const road = givenRoad ?? linkRoad;
  // A case's own path starts the form, so its answers merged in never sit under the other path's boxes.
  const startRoute = road?.route ?? "adjustment";
  const empty = useMemo<TimelineInput>(
    // A form shared on its own keeps its office in a field of its own.
    () => ({ route: startRoute, public: false, ...(office ? { [onlyKind ? "afterOffice" : "fieldOffice"]: office } : {}), ...(onlyKind ? { category: onlyKind } : {}) }),
    [office, startRoute, onlyKind],
  );
  const [form, setForm] = useState<TimelineInput>(empty);
  const [caseNumber, setCaseNumber] = useState("");
  const [key, setKey] = useState<string | null>(null);
  // Which kind of timeline `key` holds, once one is saved or opened.
  const [savedAs, setSavedAs] = useState<TimelineKind | null>(null);
  const kind = kindOf(form.category);
  // Kept apart from the green card timelines: no PERM case, account update, standing or picture of theirs.
  const apart = kind !== "green-card";
  // The form shows a saved timeline only while it's still on that one's kind.
  const saved = savedAs === kind;
  const [status, setStatus] = useState<TimelineStatus | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(startsOpen);
  const heading = useRef<HTMLElement>(null);
  useEffect(() => {
    if (startsOpen) heading.current?.focus({ preventScroll: true });
  }, [startsOpen]);
  const [state, setState] = useState<State>({ kind: "idle" });
  const [copied, setCopied] = useState<"link" | "code" | null>(null);
  const [code, setCode] = useState("");
  const [codeNote, setCodeNote] = useState("");
  const [pictureOpen, setPictureOpen] = useState(false);
  // DOL's own dates for the fixed case, from the saved timeline.
  const [dol, setDol] = useState<Pick<Mine, "permFiledOn" | "permCertifiedOn"> | null>(null);
  // When the reader's save box was ticked, null while it isn't: the save sends it, and the row keeps it with the
  // policy version (communityTimelines.save).
  const [tickedAt, setTickedAt] = useState<number | null>(null);
  const consented = tickedAt !== null;
  // The yes is asked only while the form holds a reading to save.
  const asked = prefill !== null ? consent : null;
  // The updates the extension's box put in the form, and when it was ticked; null while it isn't.
  const [added, setAdded] = useState<{ updates: AccountEvent[]; at: number } | null>(null);
  // Known at build time on both sides (NEXT_PUBLIC_CONVEX_URL), so the server draws the form too: on the timelines
  // page it sits under the lede, and a form that appeared only after the scripts ran pushed the figures down.
  const [usable] = useState(canShare);

  /**
   * Open the timeline a key holds. On a fixed case's page, its own key is read for that case; a timeline from
   * elsewhere opens only when it names no case or this one, in a PERM category, and saving it ties it to this case.
   */
  const adopt = async (k: string, fromCode: boolean, forThisCase = false) => {
    setLoading(true);
    const mine = await loadMine(k, forThisCase ? fixedCase : undefined);
    setLoading(false);
    const fits =
      !fixedCase ||
      forThisCase ||
      (mine !== null && (mine.caseNumber == null || mine.caseNumber === fixedCase) && (!mine.input.category || isPermCategory(mine.input.category)));
    const opens = kindOf(mine?.input.category);
    if (mine && !offers(opens)) {
      if (fromCode) setCodeNote(`That code opens ${KIND_WORDS[opens].join(" ")} timeline, and this form has ${KIND_WORDS[onlyKind ?? "green-card"][1]} ones.`);
      return;
    }
    if (!mine || !fits) {
      if (fromCode) setCodeNote(mine ? "That code opens a timeline for another case." : "That code doesn't open a timeline. Check that all of it was copied.");
      return;
    }
    if (fromCode) adoptKey(k, opens);
    setKey(k);
    setSavedAs(opens);
    setStatus(mine.status);
    setDol({ permFiledOn: mine.permFiledOn, permCertifiedOn: mine.permCertifiedOn });
    // A saved timeline loads after the form drew: what the reader found joins it rather than being lost.
    const loaded = { ...empty, ...mine.input };
    setForm(prefill ? filledWith(loaded, prefill) : loaded);
    setAdded(null);
    setCaseNumber(mine.caseNumber ?? "");
    // A returning author's form stays folded, so the page's own figures stay in view; a pasted code opens it, and so
    // does a case's own page, which is about that timeline.
    if (fromCode || fixedCase) setOpen(true);
    setCode("");
    setCodeNote("");
  };

  // The page's own links to the form open it, not only an address it was reached by.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const link = e.target instanceof Element ? e.target.closest("a") : null;
      if (link?.hash === `#${opensOn ?? id}` && link.pathname === window.location.pathname) setOpen(true);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [opensOn, id]);

  useEffect(() => {
    if (window.location.hash === `#${opensOn ?? id}`) setOpen(true);
    let startKind: TimelineKind | null = onlyKind;
    if (!givenRoad) {
      const fromLink = roadFromParam(new URLSearchParams(window.location.search).get("road"));
      const linked = kindOf(fromLink?.basis);
      if (fromLink && offers(linked)) {
        setLinkRoad(fromLink);
        if (fromLink.route) setForm((f) => ({ ...f, route: fromLink.route }));
        if (linked !== "green-card") {
          startKind = linked;
          setForm((f) => ({ ...f, category: linked }));
        }
      }
    }
    const forThisCase = fixedCase ? caseKey(fixedCase) : null;
    // A link to one kind's form opens that kind's timeline alone; any other opens the green card one first.
    const others = APART_KINDS.filter(offers);
    const k = startKind ? kindKey(startKind) : (forThisCase ?? ownKey() ?? others.map(kindKey).find((x) => x !== null) ?? null);
    if (k) void adopt(k, false, forThisCase !== null);
    // Runs once: the key is this browser's, whatever page the form sits on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // Changing kinds opens the one this browser saved of that kind, if any.
    if (!offers(kind) || savedAs === null || savedAs === kind) return;
    const other = kindKey(kind);
    if (other && other !== key) void adopt(other, false);
    // Runs when the kind changes only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  useEffect(() => {
    if (!prefill) return;
    // A new reading arrives as a prop and fills the form once, and its yes is asked afresh.
    setForm((f) => filledWith(f, prefill));
    setTickedAt(null);
    setOpen(true);
  }, [prefill]);

  const formPage = formTimeline(kind)?.form;
  const check = useMemo(() => validateTimeline(form), [form]);
  if (!usable) return null;
  const offered = !apart && (added !== null || updatesToAdd(form, accountUpdates).length > 0);
  const tickUpdates = (on: boolean) => {
    if (on) {
      const updates = updatesToAdd(form, accountUpdates);
      setForm((f) => mergeIntoTimeline(f, { accountEvents: updates }));
      setAdded({ updates, at: Date.now() });
    } else if (added) {
      setForm((f) => withoutUpdates(f, added.updates));
      setAdded(null);
    }
    if (state.kind !== "sending") setState({ kind: "idle" });
  };

  const set = <K extends keyof TimelineInput>(k: K, v: TimelineInput[K]) => {
    // A category that no longer takes the NIW and EB-1 details takes them out of the form with it.
    setForm((f) => withoutStrayDetails({ ...f, [k]: v }));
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
    const typed = apart ? "" : (fixedCase ?? caseNumber.trim().toUpperCase());
    if (typed !== "" && !PERM_CASE.test(typed)) {
      setState({ kind: "refused", message: "That isn't a PERM case number. Leave the box empty if the case has none." });
      return;
    }
    const k = (saved ? key : null) ?? randomHexKey();
    const said = rowSaid(e.currentTarget);
    setState({ kind: "sending" });
    const ticked = asked !== null && tickedAt !== null ? tickedAt : added?.at;
    const reply = await saveTimeline(k, typed || null, forItsGroup(form), apart ? undefined : ticked, said);
    if (reply.ok) {
      rememberKey(k, typed || null, kind);
      setKey(k);
      setSavedAs(kind);
      setStatus(reply.status);
      setAdded(null);
      onSaved?.();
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
      setSavedAs(null);
      setStatus(undefined);
      setDol(null);
      setForm(empty);
      setAdded(null);
      setCaseNumber("");
      onSaved?.();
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
  const note = saved ? statusNote(status, kind) : null;

  return (
    <div id={id} className={className}>
      {/* Above the fold, so a returning author reads where their timeline stands without opening it. */}
      {note ? (
        <p role="status" className="mb-3 border-2 border-border bg-soft-wait p-3 text-base">
          {note}
        </p>
      ) : null}
      {progress && !saved && !apart ? <p className="mb-2 text-sm text-muted-foreground">{progress}</p> : null}
      <details className={cn("group", SHARE_BOX)} data-linked={opensOn ?? id} suppressHydrationWarning open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
        <summary ref={heading} className={cn(SHARE_HEADING, "list-none [&::-webkit-details-marker]:hidden")}>
          <CaretDownIcon className="size-4 shrink-0 fold-caret" weight="bold" aria-hidden="true" />{" "}
          {saved ? (fixedCase ? "Your timeline for this case" : "Your timeline") : loading ? "Loading your timeline…" : "Add your dates"}
        </summary>

        {fixedCase && dol?.permCertifiedOn ? (
          <p className="mt-3 flex items-start gap-2 text-sm text-soft">
            <CheckIcon size={18} weight="bold" className="mt-0.5 shrink-0 text-primary-text" aria-hidden="true" />{" "}
            <span>
              DOL&apos;s record for this case: filed{" "}
              {dol.permFiledOn ? <b translate="no">{fullDay(dol.permFiledOn)}</b> : "on a date DOL doesn't show"}, certified{" "}
              <b translate="no">{fullDay(dol.permCertifiedOn)}</b>.
            </span>
          </p>
        ) : null}

        <form onSubmit={save} aria-label="Your timeline" className="mt-4 space-y-6" noValidate>
          <TimelineQuestions
            uid={uid}
            form={form}
            set={set}
            caseNumber={caseNumber}
            onCaseNumber={fixedCase ? undefined : setCaseNumber}
            road={road}
            asylum={offersAsylum}
            forms={forms}
            // A saved timeline, or one filled from a case or an account reading, opens on its answers.
            review={savedAs ? `saved-${savedAs}` : prefill}
            beforeFinish={
              asked !== null ? (
                <TickBox
                  id={`${uid}-consent-note`}
                  words={asked}
                  checked={consented}
                  onChange={(on) => {
                    setTickedAt(on ? Date.now() : null);
                    if (state.kind !== "sending") setState({ kind: "idle" });
                  }}
                />
              ) : offered ? (
                <TickBox id={`${uid}-updates-note`} words={UPDATES_BOX} checked={added !== null} disabled={loading || state.kind === "sending"} onChange={tickUpdates} />
              ) : null
            }
            finish={
              <>
                <Button type="submit" loading={state.kind === "sending"} className="max-sm:flex-1">
                  {saved ? "Save changes" : "Save my timeline"}
                </Button>{" "}
                {saved ? (
                  <Button type="button" variant="ghost" onClick={remove} disabled={state.kind === "sending"}>
                    Remove my timeline
                  </Button>
                ) : null}
              </>
            }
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
            {kind === "asylum" ? (
              <IntentLink href={ASYLUM_REPORTED_HREF} className="link inline-flex min-h-11 basis-full items-center text-base font-semibold">
                What everyone&apos;s asylum dates add up to
              </IntentLink>
            ) : (
              <Button type="button" variant="outline" onClick={async () => flash("link", await copy(`${SITE_URL}${formPage ? `/uscis-processing-times/${formPage.toLowerCase()}` : sharePath}`))}>
                {copied === "link" ? "Link copied" : `Copy the link to ${formPage ? `the ${formPage} page` : shareLabel}`}
              </Button>
            )}{" "}
            <Button type="button" variant="outline" className="ph-no-capture" onClick={async () => flash("code", await copy(key))}>
              {copied === "code" ? "Edit code copied" : "Copy my edit code"}
            </Button>{" "}
            <p className="basis-full text-sm leading-relaxed text-muted-foreground">
              The edit code opens this timeline on another phone or computer. Anyone who has it can change or remove the timeline, so keep it
              to yourself.
            </p>
          </div>
        ) : (
          <form method="post" onSubmit={openWithCode} className="mt-6 border-t-2 border-border pt-4" noValidate>
            <Label htmlFor={`${uid}-code`}>Saved one on another device? Paste its edit code</Label>
            <div className="mt-1.5 flex flex-wrap gap-3">
              <Input
                maxLength={EDIT_KEY_TEXT_MAX}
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
                Open the timeline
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
      {saved && !apart ? <TimelineStanding form={form as unknown as Record<string, unknown>} /> : null}{" "}
      {saved && picture && !apart ? (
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

/** The box for what our extension saved, as the Privacy Policy's "Timelines You Share" says it. */
const UPDATES_BOX = {
  label: "Add the updates our Chrome extension saved from my USCIS account",
  note: "We copy only each update's day, form and code, never the receipt number, and only when you press Save. Remove my timeline deletes them with it.",
} as const;

/** One yes beside Save, unticked to start: its words, and the line on what's kept. */
function TickBox({ id, words, checked, disabled, onChange }: { id: string; words: { label: string; note: string }; checked: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="border-2 border-border bg-background p-4">
      <label className="flex min-h-11 items-start gap-3 text-base">
        <input
          type="checkbox"
          className="mt-1 size-5 shrink-0 accent-primary"
          checked={checked}
          disabled={disabled}
          aria-describedby={id}
          onChange={(e) => onChange(e.target.checked)}
        />{" "}
        <b className="font-semibold">{keepWhole(words.label)}</b>
      </label>{" "}
      <p id={id} className="mt-2 text-sm leading-relaxed text-muted-foreground">
        {keepWhole(words.note)}
      </p>
    </div>
  );
}
