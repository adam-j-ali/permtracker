/**
 * The popup's "Your USCIS account" card: the consent line before anything is read, and once it's on, what was read
 * and when, the weekly nudge, and the ways to turn it off and delete what it saved. In a build that reads while the
 * tab is closed (flags.ts USCIS_BACKGROUND_READING), its switch with its own consent line under it, and whether USCIS
 * answered signed in at the last check. Every value is set as text.
 */
import { blocksInto, type Block } from "../blocks";
import { checkedLabel } from "../../../convex/lib/time";
import { shortDate } from "../../../convex/lib/months";
import { USCIS_READING_CONSENT_TEXT } from "../../../convex/lib/uscisAccountReads";
import { codeWithMeaning } from "../../../src/lib/uscis/accountCodes";
import { USCIS_BACKGROUND_READING } from "./flags";
import { KEEP_CONSENT_TEXT, KEEP_SWITCH_LABEL, sessionLine } from "./keepReading";
import { nudgeDue, type ReadingState } from "./reading";
import { el } from "../view";

export interface UscisReading {
  open: boolean;
  on: boolean;
  consentVersion: string;
  consentedAt: number | null;
  reads: {
    receipt: string;
    form: string | null;
    status: string | null;
    lastUpdate: { on: string; code: string | null } | null;
    readAt: number;
    onCase: boolean;
  }[];
  /** What the site asks the card to show of the account's cases (blocks.ts): its timeline, silent updates, a decision. */
  view?: Block[] | null;
}

/** The one plain line about where status changes come from once a receipt is read. */
export const ALERTS_LINE =
  "Each receipt your account shows gets a receipt alert by email. After that, its status changes come from our daily check of USCIS's public case status page, with no account involved.";

/** Said in place of "Last read" when the last try didn't work, and what to do when USCIS wants a sign-in. */
export function failedLine(local: Pick<ReadingState, "failed" | "lastReadAt">): string {
  const since = local.lastReadAt ? `These details were last read ${checkedLabel(local.lastReadAt)}.` : "Nothing has been read yet.";
  const todo = local.failed === "sign-in" ? " Open your USCIS account and sign in to read it again." : "";
  return `The last try didn't work. ${since}${todo}`;
}

export const NUDGE_LINE = "Your USCIS account details here are over a week old. Open your account and they're read again on their own.";

export interface UscisHandlers {
  onTurnOn(button: HTMLButtonElement, status: HTMLElement): void;
  onTurnOff(deleteSaved: boolean, status: HTMLElement): void;
  onOpenAccount(): void;
  onNudge(on: boolean): void;
  /** Reading while the tab is closed: its consent line ticked or unticked, and its switch. */
  onKeepConsent?(given: boolean, status: HTMLElement): void;
  onKeepSwitch?(on: boolean, status: HTMLElement): void;
}

/**
 * The switch, off and unusable until the consent line under it is ticked; ticking it turns the switch on, and
 * unticking it takes the consent back and turns it off.
 */
function keepEl(doc: Document, local: ReadingState, h: UscisHandlers, status: HTMLElement): HTMLElement {
  const wrap = el(doc, "div", "keep");
  const consented = local.backgroundConsentAt !== null;
  const row = el(doc, "div", "consent");
  const sw = el(doc, "input");
  sw.type = "checkbox";
  sw.id = "uscis-keep";
  sw.setAttribute("role", "switch");
  sw.checked = consented && local.background;
  sw.disabled = !consented;
  const sl = el(doc, "label", undefined, KEEP_SWITCH_LABEL);
  sl.htmlFor = "uscis-keep";
  row.append(sw, sl);

  const crow = el(doc, "div", "consent");
  const box = el(doc, "input");
  box.type = "checkbox";
  box.id = "uscis-keep-consent";
  box.checked = consented;
  const cl = el(doc, "label", undefined, KEEP_CONSENT_TEXT);
  cl.htmlFor = "uscis-keep-consent";
  crow.append(box, cl);

  box.addEventListener("change", () => {
    sw.disabled = !box.checked;
    sw.checked = box.checked;
    h.onKeepConsent?.(box.checked, status);
  });
  sw.addEventListener("change", () => {
    if (!box.checked) {
      sw.checked = false;
      return;
    }
    h.onKeepSwitch?.(sw.checked, status);
  });
  wrap.append(row, crow);
  return wrap;
}

/** One read receipt as a line: its form and number, its status, and its newest update with what its code means. */
export function readLine(r: UscisReading["reads"][number]): string {
  const parts = [`${r.form ?? "Receipt"} ${r.receipt}`];
  if (r.status) parts.push(r.status);
  if (r.lastUpdate) {
    const code = r.lastUpdate.code ? codeWithMeaning(r.lastUpdate.code) : "without a code";
    parts.push(`newest update ${code} on ${shortDate(r.lastUpdate.on) ?? r.lastUpdate.on}`);
  }
  return parts.join(", ");
}

export function uscisCardEl(
  doc: Document,
  server: UscisReading,
  local: ReadingState,
  now: number,
  h: UscisHandlers,
  keep: boolean = USCIS_BACKGROUND_READING,
): HTMLElement {
  const card = el(doc, "section", "card");
  card.setAttribute("aria-labelledby", "uscis-h");
  const head = el(doc, "h3", undefined, "Your USCIS account");
  head.id = "uscis-h";
  card.append(head);
  const status = el(doc, "p", "status-line");
  status.setAttribute("role", "status");

  if (!local.on || !server.on) {
    card.append(
      el(
        doc,
        "p",
        "sub",
        "Read what your USCIS account shows when you open it in this browser, and save it to your cases. Your name, A-Number, date of birth and address are taken out first, here in your browser.",
      ),
    );
    const row = el(doc, "div", "consent");
    const box = el(doc, "input");
    box.type = "checkbox";
    box.id = "uscis-consent";
    const label = el(doc, "label", undefined, USCIS_READING_CONSENT_TEXT);
    label.htmlFor = "uscis-consent";
    row.append(box, label);
    const on = el(doc, "button", "go wide", "Turn on reading");
    on.type = "button";
    on.disabled = true;
    box.addEventListener("change", () => {
      on.disabled = !box.checked;
    });
    on.addEventListener("click", () => {
      if (box.checked) h.onTurnOn(on, status);
    });
    card.append(row, on, status);
    return card;
  }

  const session = keep ? sessionLine(local, checkedLabel) : null;
  // A signed-out line says why nothing is being read, so it stands alone.
  const failed = local.failed !== null && !session?.caution;
  const read = local.lastReadAt ? `Last read ${checkedLabel(local.lastReadAt)}.` : "Not read yet. Open your USCIS account in this browser.";
  card.append(el(doc, "p", failed ? "notice caution" : "sub", failed ? failedLine(local) : read));
  if (session) card.append(el(doc, "p", session.caution ? "notice caution" : "sub", session.text));
  if (local.lastMessage && !failed && !session?.caution) card.append(el(doc, "p", "sub", local.lastMessage));
  if (nudgeDue(local, now)) card.append(el(doc, "p", "notice caution", NUDGE_LINE));
  if (server.view && server.view.length > 0) {
    blocksInto(doc, card, server.view);
  } else {
    card.append(el(doc, "p", "notice", ALERTS_LINE));
  }
  if (!server.view && server.reads.length > 0) {
    const ul = el(doc, "ul", "alerts");
    ul.setAttribute("aria-label", "What was read");
    for (const r of server.reads) ul.append(el(doc, "li", undefined, readLine(r)));
    card.append(ul);
  }
  const open = el(doc, "button", "go wide", "Open my USCIS account");
  open.type = "button";
  open.addEventListener("click", () => h.onOpenAccount());
  card.append(open);
  if (keep) card.append(keepEl(doc, local, h, status));

  const nudge = el(doc, "div", "consent");
  const nb = el(doc, "input");
  nb.type = "checkbox";
  nb.id = "uscis-nudge";
  nb.checked = local.nudgeOn;
  nb.addEventListener("change", () => h.onNudge(nb.checked));
  const nl = el(doc, "label", undefined, "Remind me once a week when the details here are over a week old");
  nl.htmlFor = "uscis-nudge";
  nudge.append(nb, nl);
  card.append(nudge);

  const links = el(doc, "div", "links");
  for (const [text, del] of [["Turn off", false], ["Turn off and delete what it saved", true]] as const) {
    const b = el(doc, "button", "small", text);
    b.type = "button";
    b.addEventListener("click", () => h.onTurnOff(del, status));
    links.append(b);
  }
  card.append(links, status);
  return card;
}
