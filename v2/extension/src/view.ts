/**
 * The popup's answers drawn as DOM. Every value is set as text, never as markup: a name or a status comes from an
 * answer, and none may become HTML here. Every link opens permtracker.app in a new tab.
 */
import type { AccountView, AlertRow, CaseCard } from "./account";
import type { Link, View } from "./answers";

export function el<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = doc.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function linkEl(doc: Document, l: Link): HTMLAnchorElement {
  const a = el(doc, "a", undefined, l.text);
  a.href = l.href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
}

export function errorEl(doc: Document, message: string): HTMLElement {
  const p = el(doc, "p", "error", message);
  p.setAttribute("role", "alert");
  return p;
}

export interface WatchHandler {
  /** Null when signed out: the button then asks to sign in. */
  signedIn: boolean;
  onWatch(kind: "case" | "receipt", number: string, button: HTMLButtonElement, status: HTMLElement): void;
  onSignIn(): void;
}

/** The "Watch it by email" button and its status line, added to a card's links row. */
export function watchInto(doc: Document, links: HTMLElement, w: { kind: "case" | "receipt"; number: string }, watch: WatchHandler): void {
  const status = el(doc, "p", "status-line");
  status.setAttribute("role", "status");
  const b = el(doc, "button", "small", watch.signedIn ? "Watch it by email" : "Sign in to watch it");
  b.type = "button";
  b.addEventListener("click", () => (watch.signedIn ? watch.onWatch(w.kind, w.number, b, status) : watch.onSignIn()));
  links.append(b);
  links.after(status);
}

/** One answer as a card. */
export function viewEl(doc: Document, v: View, watch?: WatchHandler): HTMLElement {
  const card = el(doc, "article", "card");
  card.append(el(doc, "p", "kicker", v.kicker), el(doc, "h2", undefined, v.title));
  if (v.status) card.append(el(doc, "span", `pill tint-${v.status.tint}`, v.status.text));
  if (v.notice) card.append(el(doc, "p", `notice${v.notice.tone === "caution" ? " caution" : ""}`, v.notice.text));
  if (v.rows.length > 0) {
    const dl = el(doc, "dl");
    for (const r of v.rows) {
      const dd = el(doc, "dd", undefined, r.value);
      if (r.note) dd.append(el(doc, "small", undefined, r.note));
      dl.append(el(doc, "dt", undefined, r.label), dd);
    }
    card.append(dl);
  }
  for (const line of v.lines ?? []) card.append(el(doc, "p", undefined, line));
  if (v.next) {
    const n = el(doc, "div", "next");
    n.append(el(doc, "strong", undefined, `Next: ${v.next.title}`), doc.createTextNode(v.next.body));
    if (v.next.link) {
      n.append(doc.createTextNode(" "), linkEl(doc, v.next.link));
    }
    card.append(n);
  }
  const links = el(doc, "div", "links");
  for (const l of v.links) links.append(linkEl(doc, l));
  card.append(links);
  if (v.watch && watch) watchInto(doc, links, v.watch, watch);
  if (v.asOf) card.append(el(doc, "p", "asof", v.asOf));
  return card;
}

export interface AccountHandlers {
  onSavedWatch(card: CaseCard, enabled: boolean, button: HTMLButtonElement, status: HTMLElement): void;
  onStop(alert: AlertRow, button: HTMLButtonElement, status: HTMLElement): void;
  onSignOut(): void;
}

/** What a saved case's watch button does next. */
export function watchLabel(watching: boolean): string {
  return watching ? "Stop watching DOL" : "Watch DOL for this case";
}

function caseCardEl(doc: Document, c: CaseCard, h: AccountHandlers): HTMLElement {
  const card = el(doc, "article", "card");
  card.append(el(doc, "p", "kicker", c.stage), el(doc, "h3", undefined, c.title), el(doc, "p", "sub", c.subtitle));
  if (c.status) card.append(el(doc, "span", `pill tint-${c.status.tint}`, c.status.text));
  if (c.next) {
    const n = el(doc, "p", `next${c.next.urgent ? " urgent" : ""}`, c.next.text);
    card.append(n);
  }
  if (c.receipts.length > 0) {
    const ul = el(doc, "ul", "receipts");
    ul.setAttribute("aria-label", "USCIS receipts");
    for (const r of c.receipts) {
      const li = el(doc, "li");
      const head = el(doc, "div", "r-head");
      head.append(el(doc, "span", undefined, `${r.form} ${r.receipt}`));
      if (r.status) head.append(el(doc, "span", `pill tint-${r.status.tint}`, r.status.text));
      li.append(head, el(doc, "p", undefined, r.detail), linkEl(doc, r.link));
      ul.append(li);
    }
    card.append(ul);
  }
  if (c.bulletin) card.append(el(doc, "p", "status-line", c.bulletin));
  if (c.priority) card.append(el(doc, "p", "status-line", c.priority));
  const links = el(doc, "div", "links");
  links.append(linkEl(doc, c.link));
  const status = el(doc, "p", "status-line");
  status.setAttribute("role", "status");
  if (c.watch) {
    const on = c.watch.watching;
    // The button names what it will do, so it carries no pressed state: the word changes instead.
    const b = el(doc, "button", "small", watchLabel(on));
    b.type = "button";
    b.dataset.watching = String(on);
    b.addEventListener("click", () => h.onSavedWatch(c, b.dataset.watching !== "true", b, status));
    links.append(b);
  }
  card.append(links, status);
  return card;
}

export function accountEl(doc: Document, v: AccountView, email: string | null, h: AccountHandlers): HTMLElement {
  const wrap = el(doc, "div");
  wrap.append(el(doc, "h2", "section", v.heading));
  if (v.cards.length === 0) {
    const empty = el(doc, "p", "notice", "No saved cases yet. Add one on PERM Tracker and it shows here with its next step.");
    wrap.append(empty, linkEl(doc, { href: "https://permtracker.app/cases/new", text: "Add a case on PERM Tracker" }));
  }
  for (const c of v.cards) wrap.append(caseCardEl(doc, c, h));
  if (v.more) wrap.append(el(doc, "p", "asof", v.more));

  const alerts = el(doc, "section", "card");
  alerts.setAttribute("aria-labelledby", "alerts-h");
  const ah = el(doc, "h3", undefined, "Your email alerts");
  ah.id = "alerts-h";
  alerts.append(ah);
  if (v.alertsNote) alerts.append(el(doc, "p", "sub", v.alertsNote));
  const live = (v.alerts ?? []).filter((a) => a.active);
  if (v.alerts && live.length === 0) alerts.append(el(doc, "p", "sub", "None yet. Look up a case or receipt and choose Watch it by email."));
  if (live.length > 0) {
    const ul = el(doc, "ul", "alerts");
    for (const a of live) {
      const li = el(doc, "li");
      const status = el(doc, "span", "sub");
      status.setAttribute("role", "status");
      const label = el(doc, "span", undefined, a.confirmed ? a.label : `${a.label} (waiting for your confirmation email)`);
      const b = el(doc, "button", "small", "Stop");
      b.type = "button";
      b.setAttribute("aria-label", `Stop ${a.label}`);
      b.addEventListener("click", () => h.onStop(a, b, status));
      li.append(label, status, b);
      ul.append(li);
    }
    alerts.append(ul);
  }
  wrap.append(alerts);

  const out = el(doc, "div", "links");
  const so = el(doc, "button", "plain", "Sign out of the extension");
  so.type = "button";
  so.addEventListener("click", () => h.onSignOut());
  out.append(so);
  if (email) out.append(el(doc, "span", "sub", `Signed in as ${email}`));
  wrap.append(out);
  return wrap;
}

/** The signed-out "My cases" panel. */
export function signedOutEl(doc: Document, onSignIn: () => void, message?: string): HTMLElement {
  const wrap = el(doc, "div", "card");
  wrap.append(
    el(doc, "h2", undefined, "Your cases and receipts, here"),
    el(
      doc,
      "p",
      "sub",
      "Sign in with your PERM Tracker account (Google, a password or an emailed code). Waiting on your own case? See its status, receipts and next step. Managing cases? See each one's next deadline.",
    ),
  );
  if (message) wrap.append(errorEl(doc, message));
  const b = el(doc, "button", "go wide", "Sign in with PERM Tracker");
  b.type = "button";
  b.addEventListener("click", onSignIn);
  wrap.append(b);
  return wrap;
}
