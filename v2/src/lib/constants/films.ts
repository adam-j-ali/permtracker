/**
 * The two explainer films, as the site serves them (public/videos/).
 *
 * Web copies of ~/money/video/hyperframes/permtracker-campaign/v3 renders (Dec 27 2026), made by its tools/web.py: H.264 and
 * AAC 96k, faststart, about 4 MB each, wide at 1280x720 and upright at 720x1280 for a phone. The captions are burned into
 * the picture; `transcript` is the voice script word for word (src/script.json), so the words are on the page for anyone who
 * cannot or would rather not play the film, and for search. Music and its credits: SOURCES.md beside the renders.
 *
 * A film that's cut again gets new file names, with the old ones sent on in next.config.ts: browsers and Cloudflare keep a
 * file under /videos for up to a week, and would show the old film under the new cover and words.
 */

export interface Film {
  /** The wide film. */
  src: string;
  /** The same film drawn upright, for a phone held upright. */
  phoneSrc: string;
  poster: string;
  title: string;
  /** One sentence, for search engines' video results. */
  description: string;
  /** Seconds, rounded. */
  duration: number;
  /** The day it was first published on the site, YYYY-MM-DD. */
  published: string;
  transcript: readonly string[];
}

export const FILM_WAITING: Film = {
  src: "/videos/waiting-dec-2026.mp4",
  phoneSrc: "/videos/waiting-dec-2026-phone.mp4",
  poster: "/videos/waiting-dec-2026.webp",
  title: "PERM Tracker for people waiting on a green card",
  description: "How to see when your case is likely to be decided and how many are ahead of it, and get an email when it moves. It's free, and you can start without an account.",
  duration: 82,
  published: "2026-12-27",
  transcript: [
    "When you're waiting on a green card, the hardest part is not knowing. Is it next month, or next year?",
    "PERM Tracker works that out from the government's own records. It's free, and you can start without an account.",
    "Type in your PERM case number, or just the date it was filed. You'll see when a decision is likely, and how many cases are ahead of yours.",
    "No case number? Search for your employer instead, and find your case from there.",
    "If you have a USCIS receipt, type that in too. You'll see how cases filed around yours are doing, and what usually comes next.",
    "Then leave your email. When your case moves, we'll write to you, so you don't have to keep checking.",
    "With a free account, your whole road is on one page. PERM, the I-140, the visa bulletin, then your green card application here, or the visa center and an interview abroad.",
    "Each step shows how long it usually takes and, where enough people have been through it, how yours compares.",
    "And if your law firm shares your case with you, its dates show up in your own calendar.",
    "These are estimates, so the dates can move. When they do, your page moves with them.",
    "PERM Tracker. Free for the people waiting, and for the attorneys helping them. permtracker.app.",
  ],
};

export const FILM_ATTORNEYS: Film = {
  src: "/videos/attorneys-dec-2026.mp4",
  phoneSrc: "/videos/attorneys-dec-2026-phone.mp4",
  poster: "/videos/attorneys-dec-2026.webp",
  title: "PERM Tracker for attorneys and their teams",
  description: "How PERM Tracker works out every PERM date from the ones you enter, moves the rest when one changes, reminds you before each deadline and lets your client look. It's free.",
  duration: 81,
  published: "2026-12-27",
  transcript: [
    "A PERM case can be lost over one date. File too early, or a day too late, and you could be starting recruitment again.",
    "PERM Tracker keeps those dates for you, and it's free.",
    "Add a case, or bring in your whole list from a spreadsheet.",
    "Enter the dates you have, and it works out the rest: the job order, the recruitment window, the first day you can file, the last day you can, and when the wage determination expires.",
    "Change one date, and the rest move with it. If a date breaks a rule, it tells you why before you file.",
    "Your dashboard opens on what's due this week, and which decisions are likely next.",
    "H-1B, H-2A, H-2B and CW-1 cases sit in the same list, each with its own deadlines.",
    "Reminders come by email, in your browser and on your calendar, so nothing rides on one person remembering.",
    "Invite your client, and they can see their own case: every step, what's next, and about how long it takes. They can look instead of calling to ask.",
    "Client data is encrypted, and each account sees only its own cases.",
    "PERM Tracker. Free for your firm, and for every client you invite. permtracker.app.",
  ],
};
