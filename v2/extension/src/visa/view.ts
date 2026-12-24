/**
 * The popup's "Your visa status" card: the consent line before anything is read, and once it's on, what the last read
 * did, the case to pick when it fits none, and the ways to turn it off. Every value is set as text.
 */
import { VISA_READING_CONSENT_TEXT } from "../../../convex/lib/visaReadingConsent";
import { visaStatus } from "../../../convex/lib/visaStatus";
import { el } from "../view";
import { RETRY_TIMES, type VisaPending, type VisaUnsaved } from "./control";

export interface VisaReading {
  open: boolean;
  on: boolean;
}

export interface VisaHandlers {
  onTurnOn(button: HTMLButtonElement, status: HTMLElement): void;
  onTurnOff(deleteSaved: boolean, status: HTMLElement): void;
  onOpenPage(): void;
  onOpenCases(): void;
  onPick(caseId: string, status: HTMLElement): void;
  onTryAgain(button: HTMLButtonElement, status: HTMLElement): void;
}

const TRYING_LINE = "Your last look isn't saved yet, because PERM Tracker couldn't be reached. The extension tries again once a minute for five minutes.";
const GAVE_UP_LINE = "Your last look wasn't saved, because PERM Tracker couldn't be reached. It's kept here until you close Chrome.";

export function visaCardEl(doc: Document, on: boolean, pending: VisaPending | null, h: VisaHandlers, unsaved: readonly VisaUnsaved[] = []): HTMLElement {
  const card = el(doc, "section", "card");
  card.setAttribute("aria-labelledby", "visa-h");
  const head = el(doc, "h3", undefined, "Your visa status");
  head.id = "visa-h";
  card.append(head);
  const status = el(doc, "p", "status-line");
  status.setAttribute("role", "status");
  const button = (cls: string, text: string, click: (b: HTMLButtonElement) => void) => {
    const b = el(doc, "button", cls, text);
    b.type = "button";
    b.addEventListener("click", () => click(b));
    return b;
  };

  if (!on) {
    card.append(el(doc, "p", undefined, "It saves the status and its dates, never your passport number or name, and it never checks State's page for you."));
    const row = el(doc, "div", "consent");
    const box = el(doc, "input");
    box.type = "checkbox";
    box.id = "visa-consent";
    const line = el(doc, "label", undefined, VISA_READING_CONSENT_TEXT);
    line.htmlFor = "visa-consent";
    row.append(box, line);
    const go = button("go wide", "Turn on", (b) => h.onTurnOn(b, status));
    go.disabled = true;
    box.addEventListener("change", () => (go.disabled = !box.checked));
    card.append(row, go, status);
    return card;
  }

  if (unsaved.length > 0) {
    const gaveUp = unsaved.some((u) => u.tries >= RETRY_TIMES);
    card.append(el(doc, "p", undefined, gaveUp ? GAVE_UP_LINE : TRYING_LINE));
    if (gaveUp) card.append(button("go wide", "Try saving it again", (b) => h.onTryAgain(b, status)));
  }
  if (pending?.read && pending.choose.length > 0) {
    const label = visaStatus(pending.read.status)?.label ?? "Your status";
    const ask = el(doc, "p", undefined, `State's page says ${label}. ${pending.message}`);
    ask.id = "visa-pick";
    const list = el(doc, "ul", "links");
    list.setAttribute("aria-labelledby", "visa-pick");
    for (const c of pending.choose) {
      const item = el(doc, "li");
      item.append(button("small", c.label, () => h.onPick(c.id, status)));
      list.append(item);
    }
    card.append(ask, list);
  } else if (unsaved.length === 0 || pending?.unknown) {
    card.append(el(doc, "p", undefined, pending?.message ?? "Check your status on State's page in this browser, and the result is saved to your case."));
  }
  if (pending?.unknown) card.append(button("go wide", "Open my cases", () => h.onOpenCases()));
  card.append(button("go wide", "Open State's status page", () => h.onOpenPage()));
  const links = el(doc, "div", "links");
  links.append(
    button("small", "Turn off", () => h.onTurnOff(false, status)),
    button("small", "Turn off and delete what it saved", () => h.onTurnOff(true, status)),
  );
  card.append(links, status);
  return card;
}
