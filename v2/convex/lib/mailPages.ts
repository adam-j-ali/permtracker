/**
 * The small web pages behind emailed links: confirm an alert, unsubscribe,
 * and the email preferences page.
 *
 * They're served by Convex HTTP actions (convex/http.ts) and branded onto
 * permtracker.app by rewrites in next.config.ts, so they can't use the site's
 * React components or stylesheet. One shell here gives them the site's look
 * (black bar, square corners, hard shadows, the lime accent) in one place.
 *
 * Three rules every page here follows:
 * - Plain HTML, no script. A GET only ever renders a page; anything that
 *   changes a subscription is a POST button, because mail gateways open
 *   every link in an inbox.
 * - Relative form actions resolve against permtracker.app, so each one needs
 *   a rewrite in next.config.ts (src/app/__tests__/convex-relative-urls-rewritten.test.ts
 *   checks this file and convex/http.ts).
 * - Every value from the database goes through `escapeHtml`.
 */

import { SITE_URL } from "./links";
import { roadAuthUrl } from "./roadNumbers";
import { allLinks, NEXT_PATHS, nextStepsFor, type ConfirmOffer } from "./alertNextSteps";
import { isProgramApproval, programOf } from "../../src/lib/flagCaseNumber";
import { TELEGRAM_ON, TELEGRAM_STOP_LINE } from "../../src/lib/alertChannels";
import {
  EMAIL_PREFERENCES_PATH,
  MAIL_KINDS,
  MAIL_RULES,
  NOTIFICATION_SETTINGS_PATH,
  subscriptionRows,
  type SubscriptionRow,
  type WaitingSignups,
  type SubscriptionState,
  PREFS_KINDS,
} from "./mailKinds";

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const PREFERENCES_URL = `${SITE_URL}${EMAIL_PREFERENCES_PATH}`;

/** The site's palette, as these pages can't read its CSS variables. */
const STYLE = `
:root{color-scheme:light}
*{box-sizing:border-box}
body{margin:0;background:#f4f4f5;color:#18181b;font:16px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif}
.wrap{max-width:560px;margin:0 auto;padding:40px 16px 56px}
.card{background:#fff;border:3px solid #000;box-shadow:6px 6px 0 #000}
.bar{display:block;background:#000;color:#fff;padding:16px 24px;font-size:19px;font-weight:800;text-decoration:none}
.bar b{color:#2ECC40}
.body{padding:28px 24px 32px}
h1{margin:0;font-size:26px;line-height:1.2;font-weight:800;letter-spacing:-.01em}
h2{margin:32px 0 4px;font-size:18px;font-weight:800}
p{margin:12px 0 0}
.muted{color:#52525b}
a{color:#1D8229;font-weight:700;text-underline-offset:3px}
form{margin:0}
.row{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px 16px;padding:14px 0;border-top:2px solid #e4e4e7}
.about{flex:1;min-width:0}
.row.focus{margin:0 -12px;padding:14px 12px;border-left:6px solid #2ECC40;background:#f0fbf1}
.what{font-weight:700}
.detail{color:#52525b;font-size:15px}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:15px}
.tag{display:block;margin-top:4px;font-size:14px;font-weight:700;color:#1D8229}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:10px 18px;font:inherit;font-size:15px;font-weight:700;color:#18181b;background:#fff;border:2px solid #000;box-shadow:3px 3px 0 #000;cursor:pointer;text-decoration:none}
.btn:active{transform:translate(2px,2px);box-shadow:1px 1px 0 #000}
.btn.go{background:#2ECC40;color:#000}
.btn.stop{background:#000;color:#fff;box-shadow:4px 4px 0 #DC2626}
.switch{display:inline-flex;align-items:center;gap:8px;min-height:44px;min-width:44px;padding:0;border:0;background:none;font:inherit;font-size:15px;font-weight:700;color:#18181b;cursor:pointer}
.switch i{display:block;width:50px;height:28px;padding:2px;border:2px solid #000;border-radius:999px;background:#2ECC40}
.switch i::after{content:"";display:block;width:20px;height:20px;margin-left:auto;border:2px solid #000;border-radius:999px;background:#fff}
.actions{margin-top:24px}
.rules{margin:28px 0 0;padding:16px 0 0;border-top:2px solid #000;color:#52525b;font-size:15px}
:focus-visible{outline:3px solid #2ECC40;outline-offset:2px}
label{display:block;margin-top:20px;font-weight:700}
.hint{display:block;font-weight:400;color:#52525b;font-size:15px}
input[type=text],input[type=url],textarea{display:block;width:100%;margin-top:6px;padding:10px 12px;font:inherit;border:2px solid #000;border-radius:0;background:#fff;color:#18181b}
textarea{min-height:128px;resize:vertical}
fieldset{margin:20px 0 0;padding:0;border:0}
legend{font-weight:700}
.check{display:inline-flex;align-items:center;gap:8px;min-height:44px;margin:4px 18px 0 0;font-weight:400}
.check input{width:20px;height:20px;accent-color:#1D8229}
.err{margin-top:6px;color:#B91C1C;font-weight:700;font-size:15px}
.note{margin-top:16px;padding:12px 14px;border:2px solid #000;background:#f0fbf1}
.empty{margin-top:24px;padding:16px 18px 20px;border:2px solid #000;background:#EDF2E9;box-shadow:3px 3px 0 #000}
.empty .what{margin:0}
.empty .actions{margin-top:16px}
.road{margin-top:24px;padding:16px 18px 18px;border:2px solid #000;background:#fff;box-shadow:4px 4px 0 #000}
.road p{margin:0}
.road .actions{margin-top:14px;display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px}
.firm{margin-top:32px;padding-top:8px;border-top:3px solid #000}
`;

/** The shared page: the brand bar and one card. `inner` is trusted HTML. */
export function htmlPage(title: string, inner: string, status = 200): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><meta name="robots" content="noindex"/><title>${escapeHtml(title)} | PERM Tracker</title><style>${STYLE}</style></head>
<body><div class="wrap"><div class="card"><a class="bar" href="${SITE_URL}"><b>PERM</b> Tracker</a><div class="body">${inner}</div></div></div></body></html>`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

/**
 * A titled message with an optional POST button (confirm, unsubscribe) or
 * link. `body` is trusted HTML: callers escape anything from the database.
 */
export function messagePage(
  title: string,
  body: string,
  action?: { post: string; label?: string } | { href: string; label: string },
  offers: readonly ConfirmOffer[] = [],
  road = "",
): Response {
  const control = !action
    ? ""
    : "post" in action
      ? `<form method="POST" action="${action.post}" class="actions"><button type="submit" class="btn go">${escapeHtml(action.label ?? "Unsubscribe")}</button></form>`
      : `<p class="actions"><a class="btn" href="${escapeHtml(action.href)}">${escapeHtml(action.label)}</a></p>`;
  return htmlPage(title, `<h1>${escapeHtml(title)}</h1><p class="muted">${body}</p>${control}${road}${offersHtml(offers)}`);
}

/**
 * Under a confirmed alert for one number that can be a step on the person's own road (a PERM case, a wage request, a
 * USCIS receipt): the free account that keeps it, with the number carried through sign-up (src/lib/carriedCase.ts
 * reads `road`). Of 1,133 people who asked for an alert in the 30 days to Dec 13 2026, 24 made an account.
 */
export function roadOfferHtml(numbers: readonly string[]): string {
  const only = numbers.length === 1 ? numbers[0] : undefined;
  const signupUrl = only ? roadAuthUrl("/signup", only) : null;
  const loginUrl = only ? roadAuthUrl("/login", only) : null;
  if (!signupUrl || !loginUrl) return "";
  const signup = escapeHtml(signupUrl);
  const login = escapeHtml(loginUrl);
  return `<div class="road"><p><b>See it on your own road.</b> When it&rsquo;s likely decided, how people like you are doing, and what to do next. Free.</p><p class="actions"><a class="btn go" href="${signup}">Save it to my road</a> <a href="${login}">Have an account? Sign in</a></p></div>`;
}

/**
 * The next alert in the chain, under a confirmation (convex/lib/alertNextSteps.ts).
 * Links only: each one opens its own form, which asks its own confirmation.
 */
export function offersHtml(offers: readonly ConfirmOffer[]): string {
  if (offers.length === 0) return "";
  const rows = offers
    .map(
      (o) =>
        `<div class="row"><div><a href="${escapeHtml(o.href)}">${escapeHtml(o.label)}</a><div class="detail">${escapeHtml(o.detail)}</div></div></div>`,
    )
    .join("");
  return `<h2>What to watch next</h2>${rows}<p class="detail">Each one asks you to confirm by email first, like this one did.</p>`;
}

/**
 * The one-tap bulletin alert from a certified PERM's email (convex/bulletinStart.ts): the category, the country and the
 * priority date the case's filing gives, with one button. `picked` keeps what was chosen when the date needs fixing.
 */
export function bulletinStartPage(opts: {
  email: string;
  token: string;
  categories: readonly { value: string; label: string }[];
  countries: readonly { value: string; label: string }[];
  /** Shown while a bulletin alert may hold the reader's own date. */
  priorityDate: string | null;
  picked?: { category: string; country: string };
  problem?: string;
}): Response {
  const options = (list: readonly { value: string; label: string }[], chosen: string | undefined) =>
    `<option value="">Choose one</option>${list
      .map((o) => `<option value="${escapeHtml(o.value)}"${o.value === chosen ? " selected" : ""}>${escapeHtml(o.label)}</option>`)
      .join("")}`;
  const date =
    opts.priorityDate === null
      ? ""
      : `<label for="pd">Your priority date <span class="hint" id="pd-why">Optional. Each email then says whether your date is current.</span></label>
<input class="field" type="date" id="pd" name="pd" value="${escapeHtml(opts.priorityDate)}" aria-describedby="pd-why${opts.problem ? " pd-problem" : ""}"${opts.problem ? ' aria-invalid="true"' : ""}/>${opts.problem ? `<p class="err" id="pd-problem" role="alert">${escapeHtml(opts.problem)}</p>` : ""}`;
  return htmlPage(
    "Turn on your visa bulletin alert",
    `<style>.field{display:block;width:100%;min-height:44px;margin-top:6px;padding:10px 12px;font:inherit;border:2px solid #000;border-radius:0;background:#fff;color:#18181b}</style>
<h1>An email when the bulletin moves</h1><p class="muted">We&rsquo;ll write to ${escapeHtml(opts.email)} when a new visa bulletin moves the cutoff for your line. Every email has a link to stop it.</p>
<form method="POST" action="/bulletin-alert/start?token=${encodeURIComponent(opts.token)}">
<label for="category">Green card category <span class="hint">It&rsquo;s on the employer&rsquo;s I-140. Ask the employer or the attorney if you aren&rsquo;t sure.</span></label>
<select class="field" id="category" name="category" required>${options(opts.categories, opts.picked?.category)}</select>
<label for="country">Country of birth</label>
<select class="field" id="country" name="country" required>${options(opts.countries, opts.picked?.country)}</select>
${date}
<p class="actions"><button type="submit" class="btn go">Email me when it moves</button></p>
</form>`,
  );
}

/**
 * A link that can't be used: missing or forged token, or one for a
 * subscription that's gone. Status 400, with a way forward instead of a bare
 * line of text.
 */
export function badLinkPage(
  reason = "This link is incomplete or out of date.",
  next = "Ask for a fresh link to your email preferences, or set up the alert again from the site.",
): Response {
  return htmlPage(
    "This link doesn't work",
    `<h1>This link doesn't work</h1><p class="muted">${escapeHtml(reason)} ${escapeHtml(next)}</p><p class="actions"><a class="btn go" href="${PREFERENCES_URL}">Email preferences</a></p>`,
    400,
  );
}

// ============================================================================
// Rating the alerts (the boxes in a case's last alert)
// ============================================================================

// Five equal columns that shrink with the card: at 320 wide each box is
// still 45px across (the body's padding narrows under 360), and 52px tall.
const RATING_STYLE = `
.scale{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;max-width:300px;margin-top:20px}
.scale .btn{min-height:52px;padding:0;font-size:20px;box-shadow:3px 3px 0 #000}
.scale .btn.picked{background:#2ECC40;outline:3px solid #000;outline-offset:2px}
.ends{display:flex;justify-content:space-between;max-width:300px;margin-top:8px;color:#52525b;font-size:14px}
.review{margin-top:24px;padding:16px 18px;border:2px solid #000;background:#f0fbf1}
.review p{margin:4px 0 0}
@media (max-width:360px){.body{padding:24px 16px 28px}}
`;

/**
 * The page a box in the email opens. Nothing is recorded yet: the score from
 * the link is marked, and each number is a submit button, so one more tap
 * sends it. `action` is the form's own path with its token, built by the
 * caller from parsed values.
 */
export function ratingPage(action: string, picked: number | null): Response {
  const buttons = [1, 2, 3, 4, 5]
    .map(
      (n) =>
        `<button type="submit" name="r" value="${n}" class="btn${n === picked ? " go picked" : ""}" aria-label="${n} of 5${n === picked ? ", your pick" : ""}">${n}</button>`,
    )
    .join(" ");
  const lead =
    picked === null
      ? "Tap a number to send it: 1 for not useful, 5 for very useful."
      : `You picked ${picked}. Tap it to send, or pick another.`;
  return htmlPage(
    "Rate your alerts",
    `<style>${RATING_STYLE}</style><h1>How useful were these alerts?</h1><p class="muted">${escapeHtml(lead)}</p>
<form method="POST" action="${action}">
<div class="scale" role="group" aria-label="Your rating">${buttons}</div>
<div class="ends" aria-hidden="true"><span>Not useful</span> <span>Very useful</span></div>
</form>`,
  );
}

/** What the thanks page says for each score: a headline, and what the note box asks. */
export function ratingWords(score: number): { title: string; ask: string } {
  if (score >= 5) return { title: "Thanks, glad they helped", ask: "Anything we could do better?" };
  if (score === 4) return { title: "Thanks, glad they were useful", ask: "What would have made it a 5?" };
  if (score === 3) return { title: "Thanks for rating them", ask: "What would have made it a 5?" };
  return { title: "Sorry they fell short", ask: "What went wrong? One line helps us fix it." };
}

/**
 * After the tap: thanks in words that match the score, a review link for every
 * score (first for a 4 or a 5, after the note box otherwise), the note box until they've written one (with the choice to leave
 * their address off it), and what comes next for a decided case.
 */
export function ratingThanksPage(opts: {
  score: number;
  /** Null for the receipt alerts, whose page names no receipt. */
  caseNumber: string | null;
  /** The form's own path with its token (as for `ratingPage`). */
  action: string;
  /** They've sent a note, now or earlier. */
  noted: boolean;
  anonymous: boolean;
  reviewUrl: string;
  /** The case's final status, which decides what "next" means. */
  status: string | null;
}): Response {
  const { score, caseNumber, action, noted, anonymous, reviewUrl, status } = opts;
  const words = ratingWords(score);
  // A receipt's rating names no receipt, so its page links what helps with any of them.
  const links = caseNumber
    ? [...nextSteps(status, caseNumber), { href: `${SITE_URL}/perm-case-status?case=${encodeURIComponent(caseNumber)}`, label: "Your case's page" }]
    : [
        { href: `${SITE_URL}/uscis-case-statuses`, label: "What each USCIS case status means" },
        { href: `${SITE_URL}/uscis-case-status`, label: "Check a receipt" },
      ];
  const lead = `You rated these alerts ${score} of 5.${noted ? (anonymous ? " Thanks for the note. We kept it without your email." : " Thanks for the note too.") : ""}`;
  // Everyone is asked, whatever they rated: inviting only the happy ones to review is what the FTC's Endorsement
  // Guides call deceptive (16 CFR 255.2, Example 11).
  const review = `<div class="review"><b>Would you leave a short review?</b><p class="muted">It helps other people waiting on a case decide whether to use the site. We show reviews whatever their stars.</p><p class="actions" style="margin-top:12px"><a class="btn go" href="${escapeHtml(reviewUrl)}">Leave a review</a></p></div>`;
  const note = noted
    ? ""
    : `<form method="POST" action="${action}">
<input type="hidden" name="r" value="${score}"/>
<label for="note">${escapeHtml(words.ask)} <span class="hint">Optional. We read every note.</span></label>
<textarea id="note" name="note" maxlength="1000"></textarea>
<label class="check"><input type="checkbox" name="anon" value="1"/> Leave my email off this note</label>
<span class="hint">Then we can't reply, and the note isn't tied to ${caseNumber ? "your case" : "your alerts"}.</span>
<p class="actions"><button type="submit" class="btn go">Send</button></p>
</form>`;
  // A good rating asks for the review first; a poor one asks what went wrong first, then for the review.
  const asks = score >= 4 ? `${review}${note}` : `${note}${review}`;
  return htmlPage(
    "Thanks for rating",
    `<style>${RATING_STYLE}</style><h1>${escapeHtml(words.title)}</h1><p class="muted">${escapeHtml(lead)}</p>${asks}
<h2>What comes next</h2>
${links.map((l) => `<p><a href="${l.href}">${escapeHtml(l.label)}</a></p>`).join("\n")}`,
  );
}

/**
 * What comes after the status the last alert reported: the alert email's own next steps (`nextStepsFor`), every link
 * of them, for the case's own program. Read by status alone, a certified LCA had been sent PERM's (Nov 2 2026). A
 * certified PERM keeps the guide to the whole wait after its steps.
 */
export function nextSteps(status: string | null, caseNumber = ""): Array<{ href: string; label: string }> {
  const s = (status ?? "").trim().toUpperCase();
  const program = caseNumber ? programOf(caseNumber) : "perm";
  const next = nextStepsFor({ program, caseNumber, status: s, isFinal: true, approved: isProgramApproval(program, s) });
  const links = allLinks(next).map((l) => ({ href: l.href, label: l.text }));
  if (program === "perm" && s === "CERTIFIED") {
    links.push({ href: `${SITE_URL}${NEXT_PATHS.waitingGuide}`, label: "The steps after PERM, and how long each takes" });
  }
  // Withdrawn, expired or anything else final: the case page says what DOL recorded.
  return links;
}

// ============================================================================
// The preferences page
// ============================================================================

export type PrefsState = SubscriptionState;

/** `kind` or `kind:id`, the row an email was about. Anything else is ignored. */
export function isFocus(s: string): boolean {
  const [kind, id, extra] = s.split(":");
  if (extra !== undefined || !(PREFS_KINDS as readonly string[]).includes(kind ?? "")) return false;
  return id === undefined || /^[A-Za-z0-9_-]{1,64}$/.test(id);
}

function rowHtml(r: SubscriptionRow, token: string, focused: string | null): string {
  const key = r.id ? `${r.kind}:${r.id}` : r.kind;
  const isFocused = key === focused;
  const meta = MAIL_KINDS[r.kind];
  return `<div class="row${isFocused ? " focus" : ""}"${isFocused ? ' id="focus"' : ""}>
  <div class="about"><div class="what">${escapeHtml(meta.one)}</div><div class="detail${r.isCaseNumber ? " mono" : ""}">${escapeHtml(r.detail)}</div>${r.note ? `<div class="detail">${escapeHtml(r.note)}</div>` : ""}${isFocused ? '<span class="tag">The email you came from was about this one</span>' : ""}</div>
  <form method="POST" action="/prefs/update?token=${encodeURIComponent(token)}"><input type="hidden" name="kind" value="${r.kind}"/>${r.id ? `<input type="hidden" name="id" value="${escapeHtml(r.id)}"/>` : ""}<button type="submit" role="switch" aria-checked="true" class="switch" aria-label="${escapeHtml(`${meta.one}: ${r.detail}`)}"><i aria-hidden="true"></i> <span>On</span></button></form>
</div>`;
}

/** The heading each kind is listed under, in the order they're shown. Every kind has one, so no row can go unlisted. */
const SUBJECTS = ["Your cases and receipts", "Processing times and the line", "Employers", "Rules and news", "Your account"] as const;
const SUBJECT_OF: Record<SubscriptionRow["kind"], (typeof SUBJECTS)[number]> = {
  case: "Your cases and receipts",
  uscis: "Your cases and receipts",
  block: "Your cases and receipts",
  month: "Your cases and receipts",
  posted: "Processing times and the line",
  queue: "Processing times and the line",
  bulletin: "Processing times and the line",
  employer: "Employers",
  policy: "Rules and news",
  newsletter: "Rules and news",
  news: "Rules and news",
  digest: "Your account",
};

/** Every row under its subject; `accountNote` closes the account's own part, which shows with no row of its own too. */
function subjectSections(rows: SubscriptionRow[], token: string, focused: string | null, accountNote: string): string {
  return SUBJECTS.map((title) =>
    section(title, rows.filter((r) => SUBJECT_OF[r.kind] === title), token, focused, title === "Your account" ? accountNote : ""),
  ).join("");
}

function section(title: string, rows: SubscriptionRow[], token: string, focused: string | null, after = ""): string {
  if (rows.length === 0 && !after) return "";
  return `<h2>${escapeHtml(title)}</h2>${rows.map((r) => rowHtml(r, token, focused)).join("")}${after}`;
}

/**
 * The sign-ups still waiting for a confirmation: a Remove on each, and one Confirm for each kind, since the kind's
 * confirm link acts on every one of it. Product news has no Confirm of its own.
 */
function waitingSection(waiting: readonly WaitingSignups[], token: string): string {
  if (waiting.length === 0) return "";
  const several = waiting.reduce((n, k) => n + k.items.length, 0) > 1;
  const kinds = waiting.map((k) => {
    const one = MAIL_KINDS[k.kind].one;
    const rows = k.items
      .map(
        (i) => `<div class="row">
  <div><div class="what">${escapeHtml(one)}</div><div class="detail">${escapeHtml(i.detail)}</div>${k.confirm ? "" : '<div class="detail">Turns on when you confirm an alert above.</div>'}</div>
  <form method="POST" action="/prefs/update?token=${encodeURIComponent(token)}"><input type="hidden" name="waiting" value="1"/><input type="hidden" name="kind" value="${k.kind}"/>${i.id ? `<input type="hidden" name="id" value="${escapeHtml(i.id)}"/>` : ""}<button type="submit" class="btn" aria-label="${escapeHtml(`Remove: ${i.detail}`)}">Remove</button></form>
</div>`,
      )
      .join("");
    const label = k.items.length === 1 ? "Confirm" : k.items.length === 2 ? "Confirm both" : `Confirm all ${k.items.length}`;
    const confirm = k.confirm
      ? `<form method="POST" action="${escapeHtml(k.confirm)}" class="actions"><button type="submit" class="btn go" aria-label="${escapeHtml(`${label}: ${k.items.map((i) => i.detail).join("; ")}`)}">${label}</button></form>`
      : "";
    return `${rows}${confirm}`;
  });
  return `<h2>Waiting for you to confirm</h2><p class="detail">${several ? "You asked for these and haven't confirmed them, so they aren't on yet." : "You asked for this and haven't confirmed it, so it isn't on yet."} One nobody confirms is deleted after 30 days.</p>${kinds.join("")}`;
}

/**
 * Browser notifications from the site's pages go to a browser, not an address, so this page can't list them. It
 * says where they stop instead.
 */
export const BROWSER_ALERTS_LINE =
  "Browser notifications aren't tied to an email address, so they aren't listed here. Stop one on the page where you turned it on, all of them in Settings, or any of them in your browser's settings.";

export function prefsPage(state: PrefsState, token: string, focus?: string | null): Response {
  const focused = focus && isFocus(focus) ? focus : null;
  const t = encodeURIComponent(token);
  const { alerts, digests, account } = subscriptionRows(state);
  const any = alerts.length + digests.length + account.length > 0;

  const accountNote =
    state.weeklyDigest === null
      ? ""
      : `<p class="detail">${escapeHtml(MAIL_KINDS.reminders.name)} and ${escapeHtml(MAIL_KINDS.updates.name.toLowerCase())} are in your <a href="${SITE_URL}${NOTIFICATION_SETTINGS_PATH}">notification settings</a>.</p>`;

  const waiting = waitingSection(state.waiting ?? [], token);
  const stopAll = `<form method="POST" action="/prefs/update?token=${t}" class="actions" id="stop-all"><input type="hidden" name="kind" value="all"/><button type="submit" class="btn stop">Stop everything</button></form>`;
  // Neither the new address nor what it gets: this inbox may be someone else's now.
  if (state.moved) {
    return htmlPage(
      "Email preferences",
      `<h1>This account moved to another email</h1><p class="muted">The PERM Tracker account that used <strong>${escapeHtml(state.email)}</strong> changed its email, and its alerts go to the new one now. You can still stop them all from here.</p>${stopAll}${any ? section("Also sent to this address", [...alerts, ...digests], token, focused) : ""}${waiting}`,
    );
  }
  const body = any
    ? // One email is turned off far more often than all of them, so the way to stop them all is named here and pressed below.
      `<p class="detail">Turn a switch off and that email stops. <a href="#stop-all">Stop everything</a> is at the end.</p>` +
      subjectSections([...alerts, ...digests, ...account], token, focused, accountNote) +
      stopAll
    : // Never a bare line: what will list here, and the one next step.
      `<div class="empty"><p class="what">Nothing is on for this address right now</p><p class="detail">Alerts you turn on at PERM Tracker list here, each with its own switch.</p><p class="actions"><a class="btn go" href="${PREFERENCES_URL}">See what you can get</a></p></div>${accountNote}`;

  return htmlPage(
    "Email preferences",
    `<h1>Your email</h1><p class="muted">Everything PERM Tracker sends to <strong>${escapeHtml(state.email)}</strong>.</p>${waiting}${any || !waiting ? body : accountNote}
<p class="rules">${escapeHtml(MAIL_RULES[2].body)} Turning something on happens on the site, and asks you to confirm first. <a href="${PREFERENCES_URL}">See everything you can get</a></p>
<p class="detail">${escapeHtml(BROWSER_ALERTS_LINE)}</p>${TELEGRAM_ON ? `\n<p class="detail">${escapeHtml(TELEGRAM_STOP_LINE)}</p>` : ""}`,
  );
}
