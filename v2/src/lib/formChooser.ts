/**
 * "Which USCIS form do I need": at most four short questions, ending on a form, who files it and USCIS's own page.
 * Every rule is from USCIS's page for the form or that form's instructions, read 2026-12-26; `source` names it. A
 * result that turns on a fact the questions don't ask says so and sends the reader to an attorney. No fee lives here
 * (the page reads src/lib/filingFees.ts) and no last day is ever printed, only the count "from the day on the notice".
 */
import { DACA_PAGE, INITIAL_REQUESTS_WORDS } from "@convex/lib/daca";

export interface Question {
  id: string;
  ask: string;
  options: readonly { label: string; to: string }[];
}

export interface ResultLink {
  href: string;
  label: string;
}

export interface FormResult {
  id: string;
  /** The form numbers, the first being the answer. Empty when there's no USCIS form to file. */
  forms: readonly string[];
  title: string;
  what: string;
  who?: string;
  notes?: readonly string[];
  /** A deadline or a risk, drawn as a warning. */
  warning?: string;
  /** Why the answer may turn on facts not asked. */
  attorney?: string;
  links?: readonly ResultLink[];
  /** USCIS pages this rests on, shown to the reader. */
  source: readonly ResultLink[];
}

const uscis = (form: string): ResultLink => ({ href: `https://www.uscis.gov/${form.toLowerCase()}`, label: `USCIS's ${form} page` });
const PERM_LINK: ResultLink = { href: "/how-perm-works", label: "How PERM works" };
/** The form a sponsored spouse fills in for either I-130. */
const I130A: ResultLink = { href: "/guides/form-i-130a", label: "Form I-130A, if it's for your spouse" };
const BULLETIN: ResultLink = { href: "/visa-bulletin", label: "Is a visa number available for your date" };
const CONSULATE: ResultLink = { href: "/consular-posts", label: "Visa interviews at each consulate" };
const NVC: ResultLink = { href: "/nvc-processing-times", label: "National Visa Center processing times" };

const N400_DAY: ResultLink = { href: "/tools/n400-early-filing", label: "Your first day to file" };

export const START = "goal";

/** The day USCIS's pages for every result were read. */
export const CHOOSER_READ = "2026-12-26";

export const CHOOSER_LIMITS = [
  "Whether you qualify. A form being the right one doesn't mean USCIS will approve it.",
  "Every exception. The form's instructions have them, and an attorney can read yours.",
] as const;

/** The note on who to ask, saying "attorney" once. */
export const attorneyNote = (why: string) => (why.includes("attorney") ? why : `${why} An attorney can check yours.`);

export const QUESTIONS: readonly Question[] = [
  {
    id: "goal",
    ask: "What do you want to do?",
    options: [
      { label: "Get a green card through a job", to: "job" },
      { label: "Get a green card through family", to: "family" },
      { label: "Work or travel while you wait", to: "wait" },
      { label: "Stay longer or change a temporary status", to: "temp" },
      { label: "Replace a green card or remove its conditions", to: "card" },
      { label: "Become a citizen or prove you are one", to: "citizen" },
      { label: "Asylum, TPS or DACA", to: "protect" },
      { label: "Challenge or follow up a USCIS decision", to: "decision" },
      { label: "Something else", to: "r-else" },
    ],
  },
  {
    id: "job",
    ask: "Where is your case?",
    options: [
      { label: "No I-140 has been filed yet", to: "job-who" },
      { label: "An I-140 is filed or being filed, and I'm in the US", to: "job-number" },
      { label: "I'm outside the US", to: "r-consular" },
    ],
  },
  {
    id: "job-who",
    ask: "Who would file the petition?",
    options: [
      { label: "An employer", to: "r-i140-employer" },
      { label: "I'd file for myself (EB-1A or a national interest waiver)", to: "r-i140-self" },
    ],
  },
  {
    id: "job-number",
    ask: "Is a visa number available for your date now?",
    options: [
      { label: "Yes", to: "job-basis" },
      { label: "No, or I don't know", to: "r-wait" },
    ],
  },
  {
    id: "job-basis",
    ask: "What would your green card application rest on?",
    options: [
      { label: "An I-140 filed earlier, or a new job since it was filed", to: "r-supj" },
      { label: "An I-140 filed at the same time", to: "r-i485" },
      { label: "A petition I filed for myself (EB-1A or a national interest waiver)", to: "r-i485" },
    ],
  },
  {
    id: "family",
    ask: "Which are you?",
    options: [
      { label: "A US citizen helping a relative", to: "citizen-for" },
      { label: "A green card holder helping a relative", to: "r-i130-lpr" },
      { label: "The relative who wants the green card", to: "relative" },
    ],
  },
  {
    id: "citizen-for",
    ask: "Who is it for?",
    options: [
      { label: "My spouse, child, parent or brother or sister", to: "r-i130-citizen" },
      { label: "My fiance(e), to marry in the US", to: "r-i129f" },
    ],
  },
  {
    id: "relative",
    ask: "Where are you now?",
    options: [
      { label: "In the US, and a visa number is available for me", to: "r-i485-family" },
      { label: "Outside the US", to: "r-consular" },
      { label: "In the US, waiting for a visa number", to: "r-wait" },
    ],
  },
  {
    id: "wait",
    ask: "What do you need?",
    options: [
      { label: "A work permit", to: "work" },
      { label: "A travel document", to: "travel" },
    ],
  },
  {
    id: "work",
    ask: "Is your green card application (I-485) pending?",
    options: [
      { label: "Yes", to: "r-ead-485" },
      { label: "No", to: "r-ead-other" },
    ],
  },
  {
    id: "travel",
    ask: "Which of these fits you?",
    options: [
      { label: "My green card application (I-485) is pending", to: "r-ap" },
      { label: "I have TPS or a TPS application pending", to: "r-ap-tps" },
      { label: "I have a green card and will be away a long time", to: "r-reentry" },
    ],
  },
  {
    id: "temp",
    ask: "Who's filing?",
    options: [
      { label: "My employer, for a work status such as H-1B, L-1 or O-1", to: "r-i129" },
      { label: "Me, to extend or change a visit, study or family status", to: "r-i539" },
    ],
  },
  {
    id: "card",
    ask: "Which green card do you have?",
    options: [
      { label: "A 10-year card", to: "r-i90" },
      { label: "A 2-year conditional card", to: "card-how" },
    ],
  },
  {
    id: "card-how",
    ask: "How did you get it?",
    options: [
      { label: "Through marriage", to: "card-need-marriage" },
      { label: "Through an investment", to: "card-need-invest" },
    ],
  },
  {
    id: "card-need-marriage",
    ask: "What's wrong with the card?",
    options: [
      { label: "It's expired, or will within 90 days", to: "r-i751" },
      { label: "It's lost or damaged, and expires later than that", to: "r-i90-conditional" },
    ],
  },
  {
    id: "card-need-invest",
    ask: "What's wrong with the card?",
    options: [
      { label: "It's expired, or will within 90 days", to: "r-i829" },
      { label: "It's lost or damaged, and expires later than that", to: "r-i90-conditional" },
    ],
  },
  {
    id: "citizen",
    ask: "Which fits you?",
    options: [
      { label: "I have a green card and want to become a citizen", to: "naturalize" },
      { label: "I became a citizen through a parent and want the certificate", to: "r-n600" },
      { label: "I was naturalized and need to replace my certificate", to: "r-n565" },
    ],
  },
  {
    id: "naturalize",
    ask: "How long have you had your green card?",
    options: [
      { label: "5 years or more", to: "r-n400" },
      { label: "3 years or more, married to and living with a US citizen", to: "r-n400" },
      { label: "Less than that, or I'm not sure", to: "r-n400-early" },
    ],
  },
  {
    id: "protect",
    ask: "Which one?",
    options: [
      { label: "Asylum, and I'm in the US", to: "r-i589" },
      { label: "Temporary Protected Status (TPS)", to: "r-i821" },
      { label: "Renewing DACA", to: "r-daca" },
      { label: "Asking for DACA for the first time", to: "r-daca-first" },
    ],
  },
  {
    id: "decision",
    ask: "What happened?",
    options: [
      { label: "My citizenship application (N-400) was denied", to: "r-n336" },
      { label: "USCIS took back an approved petition", to: "r-revoked" },
      { label: "Another application or petition was denied", to: "r-i290b" },
      { label: "It was approved and I need USCIS to act on it again", to: "r-i824" },
    ],
  },
];

const ASK_ENTRY = "How you came into the US can decide whether you can apply from inside it. Ask an attorney before you file.";

export const RESULTS: readonly FormResult[] = [
  {
    id: "r-i140-employer", forms: ["I-140"], title: "File Form I-140", what: "The petition that asks USCIS to class you for an employment green card.", who: "Your employer.",
    notes: ["Most EB-2 and EB-3 jobs need the Labor Department's labor certification (PERM, ETA-9089) before the I-140. EB-1 doesn't, and neither does a national interest waiver."],
    links: [PERM_LINK], source: [uscis("I-140")],
  },
  {
    id: "r-i140-self", forms: ["I-140"], title: "File Form I-140", what: "The petition that asks USCIS to class you for an employment green card.",
    who: "You, for EB-1A or a national interest waiver.", notes: ["Neither needs a labor certification (PERM)."],
    links: [{ href: "/self-petition", label: "The green cards you file for yourself" }], source: [uscis("I-140")],
  },
  {
    id: "r-supj", forms: ["I-485", "I-485 Supplement J"], title: "File Form I-485 with Supplement J", what: "Supplement J confirms the job your green card rests on, or names the new one.",
    who: "You file it, and the employer completes and signs its part.", notes: ["A self-petitioned EB-1A or national interest waiver doesn't use Supplement J."],
    attorney: "Changing jobs while this is pending turns on rules these questions don't ask.", links: [BULLETIN],
    source: [uscis("I-485"), { href: "https://www.uscis.gov/i-485supj", label: "USCIS's Supplement J page" }],
  },
  {
    id: "r-i485", forms: ["I-485"], title: "File Form I-485", what: "The application for a green card from inside the US.", who: "You.",
    attorney: ASK_ENTRY, links: [BULLETIN], source: [uscis("I-485")],
  },
  {
    id: "r-i485-family", forms: ["I-485"], title: "File Form I-485", what: "The application for a green card from inside the US.", who: "You, the relative.",
    notes: ["Your citizen or green card holder relative files Form I-130 first, or with it."], attorney: ASK_ENTRY,
    links: [BULLETIN], source: [uscis("I-485"), uscis("I-130")],
  },
  {
    id: "r-wait", forms: [], title: "There's no green card form to file yet", what: "You can't file Form I-485 until a visa number is available for your date.",
    notes: ["A US citizen's spouse, parent or unmarried child under 21 never waits for one."],
    links: [BULLETIN], source: [uscis("I-485")],
  },
  {
    id: "r-consular", forms: [], title: "There's no USCIS green card form for you to file", what: "Outside the US, the visa is applied for at a US embassy or consulate through the State Department.",
    notes: ["A petition (I-140 or I-130) is still filed with USCIS first."], links: [NVC, CONSULATE], source: [uscis("I-130")],
  },
  {
    id: "r-i130-citizen", forms: ["I-130"], title: "File Form I-130", what: "The petition that shows your relationship to the relative.", who: "You, the US citizen.",
    notes: ["A citizen can petition for a spouse, children married or not, parents, and brothers and sisters. You must be 21 or older for a parent, brother or sister."],
    links: [I130A], source: [uscis("I-130")],
  },
  {
    id: "r-i130-lpr", forms: ["I-130"], title: "File Form I-130", what: "The petition that shows your relationship to the relative.", who: "You, the green card holder.",
    notes: ["A green card holder can petition only for a spouse and unmarried children."], links: [I130A], source: [uscis("I-130")],
  },
  {
    id: "r-i129f", forms: ["I-129F"], title: "File Form I-129F", what: "The petition to bring a fiance(e) to the US to marry you.", who: "You, the US citizen.",
    links: [{ href: "/guides/marrying-a-us-citizen", label: "K-1, spouse visa or green card in the US" }], source: [uscis("I-129F")],
  },
  {
    id: "r-ead-485", forms: ["I-765"], title: "File Form I-765", what: "The application for a work permit.", who: "You.",
    notes: ["With an I-485 pending, the category is (c)(9)."], links: [{ href: "/guides/ead-and-advance-parole-timelines", label: "How long the work permit takes" }],
    source: [uscis("I-765")],
  },
  {
    id: "r-ead-other", forms: ["I-765"], title: "File Form I-765, if your status allows it", what: "The application for a work permit.", who: "You.",
    notes: ["The category on the form depends on your status, and only some allow one."], attorney: "Which category fits you turns on your status.",
    source: [uscis("I-765")],
  },
  {
    id: "r-ap", forms: ["I-131"], title: "File Form I-131 for advance parole", what: "A travel document to leave and come back while your I-485 is pending.", who: "You.",
    warning: "Leaving without it can end a pending application. Check your situation before you book.", attorney: "Some histories make any trip risky.",
    source: [uscis("I-131")],
  },
  {
    id: "r-ap-tps", forms: ["I-131"], title: "File Form I-131 for TPS travel authorization", what: "A travel document for someone with TPS.", who: "You.",
    warning: "Read USCIS's instructions on the risks of leaving while TPS is pending before you book.", attorney: "Travel with TPS turns on your history.",
    source: [uscis("I-131")],
  },
  {
    id: "r-reentry", forms: ["I-131"], title: "File Form I-131 for a reentry permit", what: "A permit for a green card holder to be away for a long stretch.", who: "You.",
    warning: "Apply before you leave.", attorney: "A long absence can affect your green card and citizenship.", source: [uscis("I-131")],
  },
  {
    id: "r-i129", forms: ["I-129"], title: "Your employer files Form I-129", what: "The petition for a temporary worker: H-1B, H-2, L-1, O-1, P and others.",
    who: "The employer.", links: [{ href: "/premium-processing", label: "Premium processing" }], source: [uscis("I-129")],
  },
  {
    id: "r-i539", forms: ["I-539"], title: "File Form I-539", what: "The application to extend or change a temporary status.", who: "You, with your spouse and unmarried children under 21 if they share it.",
    attorney: "Some statuses can't be extended or changed this way.", source: [uscis("I-539")],
  },
  {
    id: "r-i90", forms: ["I-90"], title: "File Form I-90", what: "The application to replace a green card.", who: "You.",
    links: [{ href: "/tools/green-card-renewal", label: "When you can renew" }], source: [uscis("I-90")],
  },
  {
    id: "r-i751", forms: ["I-751"], title: "File Form I-751", what: "The petition to remove the conditions on a green card from marriage.",
    who: "You, jointly with your spouse or with a waiver.",
    warning: "Filed jointly, it goes in during the 90 days before the card expires.",
    notes: ["USCIS's I-90 instructions say a conditional resident may not use the I-90 to replace a card that's expired or will expire within 90 days."],
    attorney: "A late filing or a separation changes what you can do.", links: [{ href: "/tools/i751-filing-window", label: "Your 90-day filing window" }],
    source: [uscis("I-751"), uscis("I-90")],
  },
  {
    id: "r-i829", forms: ["I-829"], title: "File Form I-829", what: "The petition to remove the conditions on a green card from an investment.", who: "You, the investor.",
    warning: "It goes in during the 90 days before the card expires.", attorney: "Investment cases turn on your business records.",
    source: [uscis("I-829"), uscis("I-90")],
  },
  {
    id: "r-i90-conditional", forms: ["I-90"], title: "File Form I-90", what: "The application to replace a conditional green card that's lost or damaged.", who: "You.",
    notes: ["USCIS's I-90 instructions allow this only while the card isn't expired and won't expire within 90 days. After that, you remove the conditions instead."],
    source: [uscis("I-90")],
  },
  {
    id: "r-n400", forms: ["N-400"], title: "File Form N-400", what: "The application to become a US citizen.", who: "You.",
    notes: ["USCIS lets you file 90 days before you complete the residence time.", "Other requirements apply too."], links: [N400_DAY], source: [uscis("N-400")],
  },
  {
    id: "r-n400-early", forms: [], title: "You may not be able to apply yet", what: "Most people need 5 years with a green card, or 3 while married to and living with a US citizen.",
    notes: ["USCIS lets you file 90 days before that time is up."], links: [N400_DAY],
    attorney: "Some people, such as members of the military, have other routes.", source: [uscis("N-400")],
  },
  {
    id: "r-n600", forms: ["N-600"], title: "File Form N-600", what: "The application for a Certificate of Citizenship for someone who became a citizen through a parent.",
    who: "You, or your parent for a child.", attorney: "Citizenship through a parent turns on the law on the day it happened.",
    links: [{ href: "/guides/naturalized-or-derived-citizen", label: "Did you become a citizen through a parent?" }], source: [uscis("N-600")],
  },
  {
    id: "r-n565", forms: ["N-565"], title: "File Form N-565", what: "The application to replace a naturalization or citizenship certificate.", who: "You.",
    source: [uscis("N-565")],
  },
  {
    id: "r-i589", forms: ["I-589"], title: "File Form I-589", what: "The application for asylum and withholding of removal.", who: "You.",
    warning: "Missing the 1 year from your arrival can bar asylum. File as soon as you can.",
    notes: ["If you're in immigration court, it's filed there instead."], attorney: "Asylum turns on your own history.",
    links: [{ href: "/tools/asylum-clock", label: "When you can ask for a work permit" }, { href: "/tools/annual-asylum-fee", label: "The annual asylum fee" }], source: [uscis("I-589")],
  },
  {
    id: "r-i821", forms: ["I-821", "I-765"], title: "File Form I-821", what: "The application for Temporary Protected Status.", who: "You.",
    notes: ["Add Form I-765 if you want a work permit."], links: [{ href: "/tps", label: "TPS by country" }], source: [uscis("I-821")],
  },
  {
    id: "r-daca", forms: ["I-821D", "I-765"], title: "File Form I-821D with Form I-765", what: "The request to renew DACA, and its work permit.", who: "You.",
    notes: ["Form I-765WS, a worksheet, goes with them."], links: [{ href: "/daca", label: "When to renew" }], source: [uscis("I-821D")],
  },
  {
    id: "r-daca-first", forms: [], title: "USCIS isn't processing first requests", what: `USCIS says: "${INITIAL_REQUESTS_WORDS}"`,
    links: [{ href: "/daca", label: "Where DACA stands" }], source: [{ href: DACA_PAGE.url, label: "USCIS's DACA page" }],
  },
  {
    id: "r-n336", forms: ["N-336"], title: "File Form N-336", what: "A request for a hearing on a denied citizenship application.", who: "You.",
    warning: "File within 30 days, or 33 if USCIS mailed the decision. Count from the day on the notice.",
    attorney: "The hearing turns on why it was denied.", source: [uscis("N-336")],
  },
  {
    id: "r-revoked", forms: ["I-290B"], title: "File Form I-290B", what: "An appeal of a revoked immigrant petition.", who: "Usually the petitioner.",
    warning: "A revoked immigrant petition has 15 days, or 18 if USCIS mailed the decision. Count from the day on the notice.",
    notes: ["A revoked I-130 is appealed to the Board of Immigration Appeals on Form EOIR-29 instead, in the same 15 days.", "A revoked temporary worker petition (I-129) has 30 days, or 33.", "If you're the worker on a revoked I-140, you can file only where USCIS told you that you may."],
    attorney: "Who may appeal turns on your role in the case.", source: [uscis("I-290B")],
  },
  {
    id: "r-i290b", forms: ["I-290B"], title: "File Form I-290B", what: "An appeal or a request to reopen or reconsider.", who: "The petitioner or applicant, usually not the person it was filed for.",
    warning: "Most appeals and motions have 30 days, or 33 if USCIS mailed the decision. Count from the day on the notice. A denied I-130 is appealed to the Board of Immigration Appeals on Form EOIR-29 instead.",
    attorney: "Not every decision can be appealed.", links: [{ href: "/immigration-appeals", label: "How appeals come out" }], source: [uscis("I-290B")],
  },
  {
    id: "r-i824", forms: ["I-824"], title: "File Form I-824", what: "A request to act on an approved application or petition, such as sending it to a consulate.",
    who: "The petitioner or applicant.", source: [uscis("I-824")],
  },
  {
    id: "r-else", forms: [], title: "Some other forms", what: "These questions don't cover every form. Each of these has its own page.",
    notes: [
      "I-360: widow(er)s, abuse self-petitions, religious workers and other special immigrants.",
      "I-601: a waiver when something makes you inadmissible.",
      "I-730: family of a refugee or a person granted asylum.",
      "I-918: victims of certain crimes (U status).",
      "I-914: victims of trafficking (T status).",
    ],
    attorney: "If none of these fits, an attorney can tell you which form does.",
    links: ["i-360", "i-601", "i-730", "i-918", "i-914"].map((s) => ({ href: `/uscis-processing-times/${s}`, label: `About the ${s.toUpperCase()}` })).concat({ href: "/uscis-filing-fees", label: "Every form and its fee" }),
    source: [uscis("I-360")],
  },
];

export const questionById = new Map(QUESTIONS.map((q) => [q.id, q]));
export const resultById = new Map(RESULTS.map((r) => [r.id, r]));
