/**
 * Each tracker's homepage as it opened on the day /compare read it: the first
 * screen at 1440 by 810, scaled to 960 by 540 (the owner's call, Oct 27 2026). One page load each, the homepage only, every site's
 * robots.txt allowing it; H1BPerm's is the capture taken in a person's own
 * browser that day, since its site asks scripts not to read it. H1BGrader's
 * was taken in a person's own browser on Oct 28, after Cloudflare's check
 * passed by itself, from two screens of that 1440-wide, 756-tall window joined
 * at the same page row (the top 656 rows, then rows 656 to 810). Nothing was
 * clicked or dismissed, so a site's own ad bar or cookie notice shows as it did.
 *
 * Re-take with `node node_modules/.cache/qa/rival-shots.mjs <dir>` and move each
 * `captured` with it: the page's caption dates every picture by its own day,
 * which needn't be the day its marks were re-read (Nov 3 2026 re-read the marks
 * and kept the October pictures).
 *
 * PERMTime's, Track My PERM's and Inmigreat's were taken on Dec 6 2026 in a headless Chrome at 1440 by 900, each
 * site's robots.txt allowing it, and cut to the top 810 rows before scaling, so they match the others' first screen.
 * MyCasesHub's was taken the same way on Dec 7 2026, when its row was read again, and MigraConnect's the same day, when
 * its row was first read. Immivi's was taken the same way on Dec 14 2026, signed out, the day its row was first read.
 * CaseSignal's was taken the same way on Dec 22 2026, and Summi's is its App Store listing, its own site being a bare page.
 * The five apps added that evening were taken the same way, each from the site its maker runs for it.
 */
export interface HomeShot {
  src: string;
  width: number;
  height: number;
  /** What the picture shows, for anyone who can't see it. */
  alt: string;
  /** "YYYY-MM-DD", the Eastern day the picture was taken. */
  captured: string;
}

/** This site's own first screen, taken the same way, for the pages that set it beside the others. */
export const OWN_SHOT: HomeShot = {
  src: "/images/compare/permtracker.webp",
  captured: "2026-12-24",
  width: 960,
  height: 540,
  alt: "PERM Tracker's USCIS case status page: a box for a receipt number with a green Look it up button, beside a menu of every green card step.",
};

export const HOME_SHOTS: Record<string, HomeShot> = {
  permupdate: {
    src: "/images/compare/permupdate.webp",
    captured: "2026-10-27",
    width: 960,
    height: 540,
    alt: "PERM Update's homepage: an ad across the top, a purple banner reading PERM Timeline Tracker, and a dashboard of yesterday's 791 processed and 742 certified cases.",
  },
  "perm-timeline": {
    captured: "2026-10-27",
    src: "/images/compare/perm-timeline.webp",
    width: 960,
    height: 540,
    alt: "PERM Timeline's homepage: a dark blue title banner, a list of PERM tools, and DOL's four queue figures: January 2026, December 2025, 336 days and June 2026.",
  },
  permtrack: {
    src: "/images/compare/permtrack.webp",
    captured: "2026-10-27",
    width: 960,
    height: 540,
    alt: "PermTrack's homepage: a side menu and a chart of PERM cases by filing month, under the line that DOL is deciding cases filed in January 2026.",
  },
  immilane: {
    src: "/images/compare/immilane.webp",
    captured: "2026-10-27",
    width: 960,
    height: 540,
    alt: "ImmiLane's homepage: a dark page titled PERM Tracker, an employer search box, and a chart of DOL's processing timeline by filing month.",
  },
  permqueue: {
    src: "/images/compare/permqueue.webp",
    captured: "2026-10-27",
    width: 960,
    height: 540,
    alt: "PermQueue's homepage: a dark page headed PERM Tracker, your real place in the PERM queue, beside a panel of 602 cases decided that day.",
  },
  h1bgrader: {
    src: "/images/compare/h1bgrader.webp",
    captured: "2026-10-28",
    width: 960,
    height: 540,
    alt: "H1BGrader's homepage, with a teal menu bar and a search for H-1B sponsors by company, job title or city. It also shows a strip announcing its new PERM tracker, and its top H-1B sponsors, job titles and cities for FY 2026 Q3.",
  },
  permwatch: {
    src: "/images/compare/permwatch.webp",
    captured: "2026-11-15",
    width: 960,
    height: 540,
    alt: "PermWatch's homepage: the heading PERM processing time is 300 days, a button to estimate a decision date, a photograph of a great hall with two American flags, and three figures: 300 days, a 512-day peak and a 39-day median error.",
  },
  greencardclock: {
    src: "/images/compare/greencardclock.webp",
    captured: "2026-10-28",
    width: 960,
    height: 540,
    alt: "GreenCardClock's homepage: a pale green page headed Your Green Card Clock Is Already Ticking. It shows a banner that the November 2026 visa bulletin is live, and buttons to check a priority date and explore salary data. A cookie notice runs along the bottom.",
  },
  lawfully: {
    src: "/images/compare/lawfully.webp",
    captured: "2026-10-28",
    width: 960,
    height: 540,
    alt: "Lawfully's homepage: a white page headed Lawfully, your immigration journey starts here, with two cards, one for its case tracker and one for its business plan.",
  },
  immigrationroad: {
    src: "/images/compare/immigrationroad.webp",
    captured: "2026-10-28",
    width: 960,
    height: 540,
    alt: "Immigration Road's homepage, with a green road-sign logo and buttons for the October and November 2026 visa bulletins. It also shows a chart of EB-2 cutoff dates and its green card calculator.",
  },
  h1bperm: {
    src: "/images/compare/h1bperm.webp",
    captured: "2026-10-27",
    width: 960,
    height: 540,
    alt: "H1BPerm's homepage: a dark page headed PWD, PERM and I-485 timelines, DOL's FLAG maintenance notice, and the filing days DOL is working on.",
  },
  casetracker: {
    src: "/images/compare/casetracker.webp",
    captured: "2026-11-25",
    width: 960,
    height: 540,
    alt: "CaseTracker's homepage: a headline reading Your whole caseload, checked with USCIS every day, beside a mock dashboard of law firm cases and a WhatsApp approval message.",
  },
  usacasestatus: {
    src: "/images/compare/usacasestatus.webp",
    captured: "2026-11-25",
    width: 960,
    height: 540,
    alt: "USACaseStatus's homepage: a receipt number box with sample buttons, the number split into center, year, workday and serial, and a panel naming the Nebraska Service Center.",
  },
  casestatusapi: {
    src: "/images/compare/casestatusapi.webp",
    captured: "2026-11-29",
    width: 960,
    height: 540,
    alt: "CaseStatusAPI's homepage: a headline reading Your USCIS API data, in plain English, a Check my case free button, and a sample card that turns the code FTA0 into a sentence about background checks.",
  },
  trackpetition: {
    src: "/images/compare/trackpetition.webp",
    captured: "2026-11-29",
    width: 960,
    height: 540,
    alt: "TrackPetition's homepage on a dark page: a headline reading We check +63 times a week for you, a sample receipt's timeline ending in Case Was Approved, and a Google Analytics notice along the foot.",
  },
  trackmyvisa: {
    src: "/images/compare/trackmyvisa.webp",
    captured: "2026-11-29",
    width: 960,
    height: 540,
    alt: "Track My Visa's homepage behind a cookie notice. Its headline reads The wait is long, but we know how long. App Store and Google Play buttons sit below it, with charts of a case's estimate and its neighbors to the right.",
  },
  mycaseshub: {
    src: "/images/compare/mycaseshub.webp",
    captured: "2026-12-07",
    width: 960,
    height: 540,
    alt: "MyCasesHub's homepage: a headline reading Stop refreshing. Start reading the data., a receipt number box, a chart of decided I-485 cases with a median of 225 days, and a Google ad bar reading USCIS case tracker in the bottom corner.",
  },
  trackmyi140: {
    src: "/images/compare/trackmyi140.webp",
    captured: "2026-11-29",
    width: 960,
    height: 540,
    alt: "TrackMyI140's homepage: a headline reading Track your USCIS case, I-140, I-129 and I-485, a receipt number box, and display ads on the right and along the bottom.",
  },
  immivision: {
    src: "/images/compare/immivision.webp",
    captured: "2026-11-29",
    width: 960,
    height: 540,
    alt: "The ImmiVision Case Tracker homepage, with the app's eagle icon over a headline reading The Ultimate Immigration Case Tracker for USCIS, EOIR & NVC. App Store and Google Play buttons sit below it, and a video to the right.",
  },
  permtime: {
    src: "/images/compare/permtime.webp",
    captured: "2026-12-06",
    width: 960,
    height: 540,
    alt: "PERMTime's homepage: a white page headed PERM Processing Time, and a card of DOL's figures (January 2026, December 2025 and 336 days) under a green badge reading Update needed.",
  },
  trackmyperm: {
    src: "/images/compare/trackmyperm.webp",
    captured: "2026-12-06",
    width: 960,
    height: 540,
    alt: "Track My PERM's homepage: a heading asking When will DOL decide my PERM?, boxes for a filing date or a case number, and a strip of filing months with January 2026 marked as in review on October 21, 2026.",
  },
  inmigreat: {
    src: "/images/compare/inmigreat.webp",
    captured: "2026-12-06",
    width: 960,
    height: 540,
    alt: "Inmigreat's homepage: a navy page headed Enter your receipt number and see how your block is moving, with a receipt box, buttons for seven receipt prefixes, and three cards below.",
  },
  migraconnect: {
    src: "/images/compare/migraconnect.webp",
    captured: "2026-12-07",
    width: 960,
    height: 540,
    alt: "MigraConnect's homepage: a dark purple page headed Your case, in good hands, beside a phone showing an immigration court alert that a court date changed.",
  },
  immivi: {
    src: "/images/compare/immivi.webp",
    captured: "2026-12-14",
    width: 960,
    height: 540,
    alt: "Immivi's homepage: the heading Run every immigration case from intake to approval, beside a sample law firm case card for an EB-2 PERM case at step 5 of 9.",
  },
  casesignal: {
    src: "/images/compare/casesignal.webp",
    captured: "2026-12-22",
    width: 960,
    height: 540,
    alt: "CaseSignal's homepage: the headline Know the moment USCIS moves your case, a See how it works button, and four iPhone screens of cases and timelines.",
  },
  summi: {
    src: "/images/compare/summi.webp",
    captured: "2026-12-22",
    width: 960,
    height: 540,
    alt: "Summi's App Store listing: a blue banner reading Summi: USCIS Case Tracker, AI predicted wait time, with screens showing a predicted wait for an EB-3 case.",
  },
  "uscis-cases-tracker": {
    src: "/images/compare/uscis-cases-tracker.webp",
    captured: "2026-12-22",
    width: 960,
    height: 540,
    alt: "The homepage of Case Tracker for USCIS Cases: a dark page headed All-in-one immigration case tracking app, an App Store button, and user and star counts.",
  },
  immigratus: {
    src: "/images/compare/immigratus.webp",
    captured: "2026-12-22",
    width: 960,
    height: 540,
    alt: "Immigratus's homepage: the headline Follow your immigration case without the guesswork, beside two phone screens of a case status and a court case.",
  },
  "1point3acres": {
    src: "/images/compare/1point3acres.webp",
    captured: "2026-12-22",
    width: 960,
    height: 540,
    alt: "1Point3Acres Case Tracker's homepage: a blue header, a QR code with App Store and Google Play buttons, and four phone screens.",
  },
  micaso: {
    src: "/images/compare/micaso.webp",
    captured: "2026-12-22",
    width: 960,
    height: 540,
    alt: "MiCaso's homepage: the headline Your case. Your next step. Your updates, explained, with store buttons and a phone screen in Spanish.",
  },
  migrausa: {
    src: "/images/compare/migrausa.webp",
    captured: "2026-12-22",
    width: 960,
    height: 540,
    alt: "American Solutions Center's homepage: Apps built to make life simpler, with its Case Tracker for USCIS and EOIR listed first.",
  },
  immiqueue: {
    src: "/images/compare/immiqueue.webp",
    captured: "2026-12-29",
    width: 960,
    height: 540,
    alt: "ImmiQueue's homepage: USCIS N-400 Queue Estimator, boxes for a field office, filing date and category, then a queue position of 27,173 of 37,544 pending beside a window from October 2028 to June 2031.",
  },
};

/** A tracker with no picture, and why: it has a store page and no website of its own to open. */
export const NO_HOME_PAGE: Record<string, string> = {
  "permtimeline-org": "We haven't taken a picture of its homepage yet.",
  "optpulse": "We haven't taken a picture of its homepage yet.",
  "visalytics": "We haven't taken a picture of its homepage yet.",
  "mandamus": "We haven't taken a picture of its homepage yet.",
  "immigrationqueue": "We haven't taken a picture of its homepage yet.",
  "uscis-status-tracker": "Its App Store listing names no website of its own.",
};
