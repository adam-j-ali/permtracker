import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

// Pin the test timezone BEFORE vitest spawns its worker threads — they snapshot
// process.env at creation, so this must run at config module scope (the main
// process) to take effect. `test.env.TZ` does NOT work here: the threads-pool
// workers cache the zone before that per-test injection runs. Date-sensitive
// PERM tests are calibrated to the dev TZ (America/New_York); a UTC CI runner
// would otherwise read `new Date("YYYY-MM-DD")` (UTC midnight) as the previous
// local day and shift day-deltas by one (e.g. filingWindow 20 vs 21). Forcing
// it here makes the whole suite TZ-stable on every machine without touching any
// business logic or assertions.
process.env.TZ = "America/New_York";

const sharedConfig = {
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
      "@/test-utils": path.resolve(import.meta.dirname, "./test-utils"),
      "@convex": path.resolve(import.meta.dirname, "./convex"),
      // `server-only` throws on import from anything with a DOM. Every vitest
      // project here runs happy-dom or edge-runtime, so a test of a SERVER
      // module - sitemap.ts, which reaches src/lib/db/client.ts - fails to
      // load at all, with an error that reads like a client/server mistake and
      // is not one.
      //
      // This is not a stub. The package itself ships `empty.js` for the
      // `react-server` condition, and that is exactly what Next resolves when
      // it builds a Server Component. Pointing at the package's own empty
      // build reproduces the real server resolution rather than papering over
      // the guard.
      //
      // The guard still does its job where it matters: importing a server-only
      // module from a client component is a BUILD error, and `next build`
      // still catches it. There is a dedicated test asserting no "use client"
      // file imports lib/db.
      "server-only": path.resolve(import.meta.dirname, "./node_modules/server-only/empty.js"),
    },
  },
};

// Unit-project test files that install per-file vi.mock factories for SHARED
// modules (next/navigation, convex/react, sonner, @ai-sdk/react). These must run
// with isolate:true so their mock state doesn't leak across files via the shared
// module registry (the cause of historical CI-only flakiness under shuffle).
// They run in the "unit-isolated" project; the "unit" project excludes them.
const ISOLATED_UNIT_FILES = [
  // The switch for people's own words in the search, mocked on (Dec 31 2026).
  "src/lib/search/__tests__/recordGroupRows.test.ts",
  // Next's cache call mocked: how soon a page drawn with a fallback asks to be drawn again is what's checked (Dec 31 2026).
  "src/lib/__tests__/softRead.test.ts",
  // The reads mocked and a withheld entry in the environment (Dec 31 2026).
  "src/lib/api/__tests__/employerJobWages.test.ts",
  // The same for the salary lookup's own read (Dec 31 2026).
  "src/lib/db/__tests__/employerJobsPage.test.ts",
  // Next's own refresh call: its request store reads a global that has to be there before Next first loads (Dec 31 2026).
  "src/lib/__tests__/refreshPages.test.ts",
  // The search route mocked: what the assistant sends it is what's checked (Dec 30 2026).
  "src/lib/ai/__tests__/masterSearch.test.ts",
  // Near addresses, the build plugins and Convex's sign-in mocked (Dec 30 2026).
  "src/app/__tests__/near-addresses.test.ts",
  // The note of how an account found the site, Convex mocked (Dec 29 2026).
  "src/hooks/__tests__/useKeepFoundUs.test.tsx",
  // The assistants' sign-in endpoints, Convex mocked (Dec 29 2026).
  "src/lib/connector/__tests__/endpoints.test.ts",
  "src/lib/connector/__tests__/toolSignIn.test.ts",
  // Where a follow form sends itself, the held numbers mocked (Dec 29 2026).
  "src/lib/__tests__/postFollow.test.ts",
  // The USCIS page readers' year bound, the database client mocked (Dec 29 2026).
  "src/lib/db/__tests__/uscisQuarterlyYears.test.ts",
  // Listing a relative's case in the chat, the Convex client mocked (Dec 28 2026).
  "src/lib/ai/__tests__/familyActions.test.ts",
  // The API's refusal of personal dates in an address, the key check mocked (Dec 29 2026).
  "src/lib/api/__tests__/personalDates.test.ts",
  // The API's state figures, the database client mocked (Dec 28 2026).
  "src/lib/api/__tests__/stateReads.test.ts",
  // The records search with a source's switch set either way (Dec 28 2026).
  "src/lib/search/__tests__/records.test.ts",
  // The open jobs at employers that have filed PERM, the database client mocked (Dec 26 2026).
  "src/lib/db/__tests__/openJobs.test.ts",
  // The seasonal jobs still open at an employer, the database client mocked (Dec 26 2026).
  "src/lib/db/__tests__/seasonalOpenings.test.ts",
  "src/lib/privacy/__tests__/withheld.test.ts",
  // A development copy's kept answers, the database client mocked (Dec 26 2026).
  "src/lib/db/__tests__/devReadCache.test.ts",
  // USCIS's sandbox for the admin's demo, the session, Convex and the database mocked (Dec 25 2026).
  "src/lib/uscis/__tests__/sandboxSession.test.ts",
  "src/lib/uscis/__tests__/receiptCheck.test.ts",
  "src/lib/uscis/__tests__/callLog.test.ts",
  // A failed redraw's report, Sentry mocked (Dec 25 2026).
  "src/lib/__tests__/failed-redraw-is-reported.test.ts",
  // The assistant and the days decided later, their switch and Convex mocked (Dec 24 2026).
  "src/lib/ai/__tests__/laterDecisionActions.test.ts",
  // The assistant and a request it can't see, its switch and the home page's reads mocked (Dec 24 2026).
  "src/lib/ai/__tests__/ownRequests.test.ts",
  // The assistant's follows, exports and invitations, Convex mocked; Google's sign-in window, Convex Auth mocked (Dec 23 2026).
  "src/lib/ai/__tests__/reachActions.test.ts",
  // The assistant restoring a case, its bulletin alert and a client's link, Convex mocked (Dec 24 2026).
  "src/lib/ai/__tests__/undoActions.test.ts",
  "src/hooks/__tests__/useCaseDeletedToast.test.tsx",
  "src/hooks/__tests__/useLeave.test.tsx",
  "src/hooks/__tests__/useNotificationActions.test.ts",
  // The sign-in library as patched, Convex mocked under it (Dec 24 2026).
  "src/lib/auth/__tests__/renewal-errors-keep-the-session.test.ts",
  "src/hooks/__tests__/useGoogleSignIn.test.tsx",
  // The assistant's newest actions, Convex and DOL's record mocked (Dec 23 2026).
  "src/lib/ai/__tests__/moreActions.test.ts",
  // A locked account at the page guard, Convex mocked (Dec 23 2026).
  "src/lib/auth/__tests__/lockedGoogle.test.ts",
  // Names ordered as printed, and every way into a withheld row, the database client mocked (Dec 23 2026).
  "src/lib/db/__tests__/nameOrderWithheld.test.ts",
  "src/lib/db/__tests__/withheldWaysIn.test.ts",
  // A search by part of a withheld name, its database client mocked (Dec 23 2026).
  "src/lib/db/__tests__/partialNameWithheld.test.ts",
  // An employer's newest filings, the statement read through a mocked client (Dec 23 2026).
  "src/lib/db/__tests__/newestRows.test.ts",
  // The filing charts held by month, their table read through a mocked client (Dec 23 2026).
  "src/lib/__tests__/uscisChartMonths.test.ts",
  // The page guard's rule for a ?code= in an address, its sign-in library mocked (Dec 23 2026).
  "src/lib/auth/__tests__/googleCode.test.ts",
  // One place's stored figures, for a case's card and the assistant, their reads mocked (Dec 23 2026).
  "src/app/api/place-steps/__tests__/route.test.ts",
  "src/lib/api/__tests__/placeAnswer.test.ts",
  // The assistant's reading of the home page, its account and routes mocked (Dec 22 2026).
  "src/lib/greenCard/__tests__/homeForChat.test.ts",
  // The API's record lists, read through a mocked client (Dec 22 2026).
  "src/lib/api/__tests__/recordReads.test.ts",
  // The API's state figures, their client and public reads mocked (Dec 28 2026).
  "src/lib/api/__tests__/stateReads.test.ts",
  // USCIS's quarterly figures, read through a mocked client (Dec 22 2026).
  "src/lib/db/__tests__/uscisFigures.test.ts",
  // The two counts Google Analytics gets, its switch and the off flag mocked (Dec 22 2026).
  "src/lib/__tests__/ga4Counts.test.ts",
  // The name list kept while it reloads, read through a mocked client (Dec 22 2026).
  "src/lib/db/__tests__/nameSuggestReload.test.ts",
  // The other sources' marks on a step's bar, read through mocked readers (Dec 22 2026).
  "src/lib/db/__tests__/stepMarks.test.ts",
  // How long a listed case has held its status, read through a mocked client (Dec 22 2026).
  "src/lib/db/__tests__/statusSince.test.ts",
  // The newest day of each program, read through mocked boards (Dec 22 2026).
  "src/lib/db/__tests__/newestDays.test.ts",
  "src/lib/db/__tests__/newestReads.test.ts",
  // The extension's background read with the notices switch pinned off (Dec 14 2026; caseAddresses covers the notices).
  "extension/__tests__/keepReading.test.ts",
  // The extension's service worker run against a stand-in Chrome, with its reading switch mocked (Dec 9 2026).
  "extension/__tests__/serviceWorker.test.ts",
  "extension/__tests__/visaReading.test.ts",
  // The case index's last update, read through a mocked database client (Dec 2 2026).
  "src/lib/search/__tests__/freshness.test.ts",
  // One posted row at every office, read through a mocked database client (Dec 9 2026).
  "src/lib/db/__tests__/postedReadings.test.ts",
  // Added 2026-12-02: the rule explainer links mock @/lib/content.
  "src/lib/policy/__tests__/ruleExplainers.test.ts",
  // Added 2026-11-30: the sample's day and its block rows mock ../client.
  "src/lib/db/__tests__/dateSourcesSampleDay.test.ts",
  "src/lib/db/__tests__/smallStageRecords.test.ts",
  "src/lib/db/__tests__/officeReportedCases.test.ts",
  "src/lib/db/__tests__/reportedCasesBuiltAt.test.ts",
  "src/lib/db/__tests__/uscisSampleBlockRows.test.ts",
  // A receipt range's reads, through a mocked database client (Dec 21 2026).
  "src/lib/db/__tests__/uscisSampleSlices.test.ts",
  "src/lib/db/__tests__/seasonalWageRequests.test.ts",
  "src/lib/db/__tests__/permCaseDetail.test.ts",
  // Added 2026-11-21: the wage bands by year mock ../client.
  "src/lib/db/__tests__/wageBandsByYear.test.ts",
  // Added 2026-11-23: the state facet's coverage marker mocks next/cache and ../client.
  "src/lib/db/__tests__/stateFacetCoverage.test.ts",
  "src/lib/db/__tests__/pwdLikely.test.ts",
  "src/lib/db/__tests__/officialHeadlines.test.ts",
  // Added 2026-10-10: each mocks the database client (or Convex and Convex
  // Auth, for the sign-in gate) per test.
  "src/lib/db/__tests__/warnForSlug.test.ts",
  // Real worker threads and a fresh read layer per test (Nov 8 2026).
  "src/lib/db/__tests__/localReads.test.ts",
  // Mocks the database client so a group read can fail on cue (Nov 9 2026).
  "src/lib/db/__tests__/groups-failed-read.test.ts",
  "src/lib/db/__tests__/estimateReadsRecorded.test.ts",
  "src/lib/db/__tests__/seasonalScoreFailedRead.test.ts",
  // Mocks the database client to count how often one bulletin is recorded (Nov 9 2026).
  "src/lib/db/__tests__/bulletinRecordedOnce.test.ts",
  // Each mocks the database client under the links DOL's files draw between filings (Nov 9 2026).
  "src/lib/db/__tests__/caseLinks.test.ts",
  "src/lib/db/__tests__/filingDayLinks.test.ts",
  // The finder's window read and the one function that answers an ask: each stands in for the database (Nov 10 2026).
  "src/lib/db/__tests__/filedWindow.test.ts",
  "src/lib/__tests__/findCase.test.ts",
  "src/lib/__tests__/first-reads.test.ts",
  "src/lib/db/__tests__/employerHeld.test.ts",
  // Mocks the database client to answer the day a case's RFI began (Nov 9 2026).
  "src/lib/db/__tests__/rfiEnteredOn.test.ts",
  // Mocks the database client under an employer's wage requests and PERM applications by year (Nov 12 2026).
  "src/lib/db/__tests__/employerStarts.test.ts",
  // Added 2026-11-04: mocks the database client under consularPosts; in the shared pool a file that
  // loaded consularPosts first left the real client in place (CI red on 714e620f).
  "src/lib/db/__tests__/embassyNotices.test.ts",
  // Added 2026-11-05: each mocks the database client under State's nonimmigrant issuances and its refusals by ground.
  "src/lib/db/__tests__/nivIssuances.test.ts",
  "src/lib/db/__tests__/visaRefusals.test.ts",
  // Added 2026-11-04: mocks the database client and the employer map under lcaYears.
  "src/lib/db/__tests__/lcaYears.test.ts",
  "src/lib/db/__tests__/tableColumns.test.ts",
  "src/lib/db/__tests__/processingTimesHydrate.test.ts",
  "src/lib/db/__tests__/storedMs.test.ts",
  // Added 2026-10-15: mocks the database client to grade one case two ways.
  "src/lib/db/__tests__/gradeClock.test.ts",
  "src/lib/db/__tests__/debarments.test.ts",
  "src/lib/db/__tests__/reference.test.ts",
  // Added 2026-10-29: mocks the database client and the doc reader for the job code finder.
  "src/lib/db/__tests__/socTitles.test.ts",
  // Added 2026-11-25: the I-140 quarter reader mocks ../publicData.
  "src/lib/db/__tests__/uscisI140.test.ts",
  // Added 2026-11-25: the planner's NVC spans mock ../client.
  "src/lib/db/__tests__/planFiguresNvc.test.ts",
  // Added 2026-11-02: mocks the four readers behind one SOC code's profile.
  "src/lib/db/__tests__/socProfile.test.ts",
  "src/lib/auth/__tests__/authGate.test.ts",
  // Added 2026-10-19: drives the proxy signed in, with Convex Auth mocked.
  "src/lib/auth/__tests__/proxyCarried.test.ts",
  // Added 2026-10-02. The API layer's tests mock the database client, the
  // key check and the reads; isolated so no neighbour inherits those mocks.
  // Added 2026-12-25: the receipt lookup with its switch on and off; the registry reads the switch as it loads.
  "src/lib/api/__tests__/caseBatch.test.ts",
  "src/lib/api/__tests__/receiptStatus.test.ts",
  "src/lib/api/__tests__/receiptStatusClosed.test.ts",
  "src/lib/api/__tests__/usage.test.ts",
  "src/lib/api/__tests__/toolUsage.test.ts",
  "src/lib/api/__tests__/route.test.ts",
  "src/lib/api/__tests__/mcp.test.ts",
  "src/lib/api/__tests__/reads.test.ts",
  "src/lib/api/__tests__/employerLookup.test.ts",
  "src/lib/api/__tests__/lookupRoute.test.ts",
  "src/lib/api/__tests__/socLookup.test.ts",
  // Added 2026-10-08: the key check (fetchQuery's answers), live lookups
  // (discovery, the counter) and exports (the reads) mock per test.
  "src/lib/api/__tests__/auth.test.ts",
  "src/lib/api/__tests__/live.test.ts",
  "src/lib/api/__tests__/exports.test.ts",
  "src/lib/api/__tests__/webhooksApi.test.ts",
  // Added 2026-11-25: the figure reads (API 1.2) mock every database reader they call.
  "src/lib/api/__tests__/figureReads.test.ts",
  "src/lib/db/__tests__/openDataArchive.test.ts",
  "src/lib/ai/__tests__/pageForAssistant.test.ts",
  "src/lib/ai/__tests__/page-context.test.tsx",
  // Added 2026-10-12: mocks convex/nextjs per test.
  "src/lib/ai/__tests__/caseActions.test.ts",
  "src/lib/__tests__/toast.test.ts",
  // Mocks posthog-js; in the shared pool the mock would leak into every
  // file that imports @/lib/analytics after it.
  "src/lib/__tests__/analyticsConsent.test.ts",
  // Mock posthog-js, or start the real library: either would leak into the shared pool.
  "src/lib/__tests__/visitLinks.test.ts",
  "src/lib/__tests__/visitJoin.test.ts",
  // Added 2026-10-17: makes one real guide read as a draft by mocking
  // @/lib/content, which every content test imports.
  "src/lib/content/__tests__/drafts.test.ts",
  // Added 2026-11-04: the victim, isolated. In the shared pool a file that left @/lib/content or its reads
  // altered made this guide answer 404 (local pnpm check); it passes alone and beside drafts.test.ts.
  "src/lib/content/__tests__/sharedImage.test.ts",
  // Added 2026-11-04: replaces Convex Auth's middleware and convex/nextjs, like proxyCarried.test.ts.
  "src/lib/auth/__tests__/proxyReturnTo.test.ts",
  "src/lib/auth/__tests__/proxyKeep.test.ts",
  // Added 2026-11-04 from the tests audit: each mocks a module other files in the shared pool use
  // for real (convex/nextjs and Convex Auth, @/lib/sentry, entityLinks, the database client and
  // three read modules, the AI providers). The config's own rule: a file that mocks a shared module
  // runs isolated, or a later file gets its mock (714e620f went red this way the same day).
  "src/lib/auth/__tests__/proxyStart.test.ts",
  "src/lib/db/__tests__/boardDoc.test.ts",
  "src/lib/db/__tests__/checkTimesRead.test.ts",
  "src/lib/ai/__tests__/summarize.test.ts",
  "src/lib/db/__tests__/osha.test.ts",
  "src/lib/db/__tests__/whd.test.ts",
  "src/lib/scorecard/rivals.test.ts",
  // Mocks fs, gray-matter and reading-time; the likely reason sharedImage.test.ts read an empty
  // post list in the shared pool (isolating the victim alone left the mocker free to hit another).
  "src/lib/content/__tests__/index.test.ts",
  // Mocks ../client and ../employerSlugs (Nov 4 2026).
  "src/lib/db/__tests__/sponsorRecords.test.ts",
  // Both mock ../client and the wage-view module; shared-pool leaks would
  // hand one file's mock to the other.
  "src/lib/db/__tests__/lcaDefaultView.test.ts",
  "src/lib/db/__tests__/wageViews.test.ts",
  "src/hooks/__tests__/useJobDescriptionTemplates.test.ts",
  "src/hooks/__tests__/useChatWithPersistence.test.ts",
  "src/hooks/__tests__/useToolOrchestrator.test.ts",
  // Turso read-layer tests that mock ../client and import modules which
  // share `../cases` underneath. In the shared pool the first file to load
  // `cases.ts` binds it to ITS mock; every later file's mock then sees no
  // calls (6 failures on 2026-09-02 that each passed alone).
  "src/lib/db/__tests__/decisionPace.test.ts",
  "src/lib/db/__tests__/liveCases.test.ts",
  "src/lib/db/__tests__/unifiedSearch.test.ts",
  "src/lib/db/__tests__/caseSearchReads.test.ts",
  "src/lib/db/__tests__/stageCohorts.test.ts",
  "src/lib/db/__tests__/searchFilters.test.ts",
  "src/lib/db/__tests__/pwdCases.test.ts",
  "src/lib/db/__tests__/lcaCases.test.ts",
  "src/lib/db/__tests__/entityReads.test.ts",
  // Added 2026-09-13. Mocks ../client like its siblings above, so it needs the
  // isolated pool for the same reason: in the shared registry whichever file
  // registers its factory first wins and the rest see a `rows` nobody called.
  "src/lib/db/__tests__/wageFilterOptions.test.ts",
  // Added 2026-08-30. This file mocks `@/lib/db/client`, and so do four
  // other files in the same project. With `isolate: false` they share one
  // module registry per worker, so whichever registers its factory first
  // wins and the others' `rows` resolves to a function that was never given
  // an implementation - `r` comes back undefined and the failure reads as a
  // bug in the code under test. It passed alone and failed in the full run,
  // which is the signature. The other turso mockers were already here or
  // are ordered such that they have not collided yet; this one collides.
  "src/lib/db/__tests__/stageCases.test.ts",
  // Mocks `@libsql/client` and calls vi.resetModules() per case, so it needs
  // its own registry - under isolate:false it poisons whatever runs next.
  "src/lib/db/__tests__/clientRetry.test.ts",
  // Same reason: mocks `@libsql/client` and resets modules per case.
  "src/lib/db/__tests__/clientRoute.test.ts",
  // Same again, and it sets the withheld-name settings before each import.
  "src/lib/db/__tests__/clientWithheld.test.ts",
  // Added 2026-11-21, the same way: a withheld employer's older spellings, through rows().
  "src/lib/db/__tests__/olderSpellingsWithheld.test.ts",
  "src/lib/db/__tests__/historyWithheld.test.ts",
  "src/lib/db/__tests__/filingMonthsWithheld.test.ts",
  // Same again, and it stubs NODE_ENV before each import.
  "src/lib/db/__tests__/clientDevTag.test.ts",
  // Added 2026-09-27. Each mocks ./client (and caseLookupHistory also mocks
  // ./caseDiscovery). In the shared pool caseLookupHistory's discoverCase mock
  // leaked into caseDiscovery.test.ts, which then read null for a real hit:
  // green alone, red in the full run, the same signature as the others here.
  "src/lib/db/caseLookupHistory.test.ts",
  "src/lib/db/decidedDays.test.ts",
  "src/lib/db/__tests__/wagePlaceFilters.test.ts",
  // The victim and the other leaker: it failed again in the next full run
  // with caseLookupHistory already moved, because embedLookup.test.ts (Sep 26)
  // mocks ./caseDiscovery in the same shared registry. Isolating the victim
  // means no neighbour can decide what it imports.
  "src/lib/db/caseDiscovery.test.ts",
  // Added 2026-12-24. Mocks ./client for the recheck of an appealed case.
  "src/lib/db/caseRecheck.test.ts",
  "src/lib/db/embedLookup.test.ts",
  // Added 2026-10-01. Mocks ../client, ../tableColumns and ../employerSlugs;
  // isolated from the start rather than after its first shared-pool collision.
  "src/lib/db/__tests__/lcaProfile.test.ts",
  "src/lib/db/__tests__/uscisH1b.test.ts",
  "src/lib/db/__tests__/uscisQuarterly.test.ts",
  // Added 2026-11-10. Mocks ../client and sets per-test answers.
  "src/lib/db/__tests__/employerHistory.test.ts",
  // Added 2026-11-21. Mocks ../client with an answer per table.
  "src/lib/db/__tests__/permCasesHistory.test.ts",
  // Added 2026-11-24. Mocks @sentry/nextjs onto a real Sentry Node client, which holds process-wide state (its
  // client, its HTTP and console hooks): no neighbour may share its process.
  "src/lib/__tests__/sentry-config.test.ts",
  // Added 2026-12-02. Mocks ../client, react's cache and server-only for the seasonal record's hourly read.
  "src/lib/db/__tests__/seasonalDecisionHours.test.ts",
  "src/lib/db/__tests__/uscisDecisions.test.ts",
  // Added 2026-12-02. Mocks ../client and server-only for the LCA months' parser.
  "src/lib/db/__tests__/lcaDecidedMonths.test.ts",
  // Added 2026-12-29. Switches the receipt lookup on for the whole list of the site's parts.
  "src/lib/__tests__/reach-coverage.test.ts",
  // Added 2026-11-23. Mocks ../client and sets per-test answers.
  "src/lib/db/__tests__/wageDeterminations.test.ts",
  "src/lib/db/__tests__/caseWageContext.test.ts",
  "src/lib/db/__tests__/smallReadsThrow.test.ts",
  "src/lib/db/__tests__/scorecard.test.ts",
  // Mocks ../client and ../employerSlugs, and imports a dozen readers at once.
  "src/lib/db/__tests__/lastReadsRecordOrThrow.test.ts",
  // Added 2026-10-03. Both mock ../client and set per-test answers.
  "src/lib/db/__tests__/seasonalCases.test.ts",
  "src/lib/db/__tests__/employerProgramsSeasonal.test.ts",
  // Added 2026-11-21. Mock ../client with ../employerSlugs or ../olderFiles, and set per-test answers.
  "src/lib/db/__tests__/employerProgramsOlder.test.ts",
  // Added 2026-12-13. Mocks ../client, ../employerSlugs, ../olderFiles and ../seasonalProfile.
  "src/lib/db/__tests__/employerProgramsIndex.test.ts",
  "src/lib/db/__tests__/olderFiles.test.ts",
  "src/lib/db/__tests__/employerSlugs.test.ts",
  "src/lib/db/__tests__/otherEmployers.test.ts",
  "src/lib/db/__tests__/firmPrograms.test.ts",
  "src/lib/db/__tests__/seasonalEmployers.test.ts",
  // Added 2026-11-04: stands in for next/cache and fetch.
  "src/lib/__tests__/convexStatic.test.ts",
  // Added 2026-11-04: every other shared-pool file that mocked a module
  // (shared-pool-mocks.test.ts now fails on a new one).
  "src/lib/__tests__/errors.test.ts",
  "src/lib/__tests__/funnelEvents.test.tsx",
  "src/lib/ai/__tests__/providers.test.ts",
  "src/lib/db/__tests__/bulletin.test.ts",
  "src/lib/db/__tests__/changes.test.ts",
  "src/lib/db/__tests__/entityBrowse.test.ts",
  "src/lib/db/__tests__/liveEmployers.test.ts",
  "src/lib/db/__tests__/lookupFilingDay.test.ts",
  "src/lib/db/__tests__/rfiBlend.test.ts",
  "src/lib/db/__tests__/consularPosts.test.ts",
  "src/lib/db/__tests__/newEmployers.test.ts",
  "src/lib/db/__tests__/visaIssuances.test.ts",
  "src/lib/db/entityLinks.test.ts",
  "src/lib/db/uscisCaseStatus.test.ts",
  "src/lib/forms/__tests__/formText.test.ts",
  "src/lib/uscis/__tests__/torchClient.test.ts",
  // Added 2026-11-30: sets the shared count file's variable and loads fresh copies of the paging budget.
  "src/lib/net/deepPagingStore.test.ts",
];

export default defineConfig({
  plugins: [react()],
  ...sharedConfig,
  // Cache directory for Vite (vitest uses cacheDir/vitest internally). Each checkout keeps its own, inside its own
  // folder: a worktree links the main tree's node_modules, so a cache under node_modules is shared, rebuilt under
  // each run by the others, and test files fail to load (docs/notes/testing.md, Nov 9 and Dec 1 2026).
  cacheDir: process.env.VITEST_CACHE_DIR || "./.vitest-cache",
  test: {
    // Reporter configuration
    reporters: process.env.CI ? ["json", "github-actions"] : ["default"],
    outputFile: {
      json: "./coverage/test-results.json",
    },

    // Pre-bundle the heaviest packages the component tree imports. A happy-dom
    // file under isolate:true starts in a fresh worker and loads every package
    // anew, and @phosphor-icons/react alone is about 1,500 modules. Bundled,
    // the import phase of a 29-file components sample fell from 212 s to 30 s
    // and its wall time from 135 s to 63 s (Oct 8 2026, runs interleaved
    // A B B A). "client" is the mode the happy-dom projects run in; node and
    // edge-runtime ones are untouched. Mocks of these packages still apply
    // (vitest.setup.ts's motion/react, the Phosphor mocks): the whole
    // components project passed with this on.
    deps: {
      optimizer: {
        client: {
          enabled: true,
          include: [
            "@phosphor-icons/react",
            "@phosphor-icons/react/ssr",
            "motion/react",
            "date-fns",
            "@radix-ui/react-dialog",
            "@radix-ui/react-tooltip",
            "@radix-ui/react-popover",
            "@radix-ui/react-dropdown-menu",
            "cmdk",
            "sonner",
            "class-variance-authority",
          ],
        },
      },
    },

    // Coverage configuration
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "lcov", "json-summary"],
      reportsDirectory: "./coverage",
      include: [
        "src/**/*.{ts,tsx}",
        "convex/**/*.ts",
        "!**/__tests__/**",
        "!**/test-utils/**",
      ],
      exclude: [
        "src/**/*.d.ts",
        "convex/_generated/**",
        "**/*.stories.{ts,tsx}",
      ],
      // No thresholds: Vitest reads a key under `thresholds` as a file glob, so the old
      // `global: {...}` matched no file and never applied, and no workflow runs coverage
      // (Nov 4 2026). Add top-level numbers only with a workflow that runs --coverage.
    },

    // Three-tier project structure optimized for SPEED
    projects: [
      {
        // Unit + PERM tests combined - fast, pure functions
        // Using happy-dom (faster than jsdom) with shared environment
        extends: true,
        test: {
          name: "unit",
          environment: "happy-dom",
          include: [
            "src/lib/**/*.test.{ts,tsx}",
            "src/hooks/**/*.test.{ts,tsx}",
            "convex/lib/perm/**/*.test.ts",
            "convex/lib/*.test.ts",
            // The browser extension's pure parts (extension/src); happy-dom gives them a DOMParser.
            "extension/**/*.test.ts",
            // The `permtracker` npm package: the SDK and the CLI, against a fake fetch.
            "sdk/**/*.test.ts",
          ],
          // These files install per-file vi.mock factories for SHARED modules
          // (next/navigation, convex/react, sonner, @ai-sdk/react) with mutable
          // state. Under isolate:false the module registry is shared across files
          // in the same worker, so their mocks leak into each other and flake
          // (only under sequence.shuffle / CI). Vitest's own guidance: keep files
          // that "depend on a fresh module instance for vi.mock factories"
          // isolated. They run in the "unit-isolated" project below instead.
          // `*.ssr.test.*` runs in the `ssr` project: real node, real
          // motion. See that project for why it cannot live here.
          exclude: [...ISOLATED_UNIT_FILES, "**/*.ssr.test.*"],
          globals: true,
          setupFiles: "./vitest.setup.ts",
          // Room for GitHub's busiest machine, over four times slower than a laptop on some runs.
          testTimeout: 15000,
          isolate: false, // Share environment for speed
        },
      },
      {
        // Mock-stateful unit files that need a fresh module graph per file.
        // Same happy-dom environment and setup as `unit`, but isolate:true so
        // their per-file vi.mock factories don't leak across files. Small set,
        // so the speed cost is negligible.
        extends: true,
        test: {
          name: "unit-isolated",
          environment: "happy-dom",
          include: ISOLATED_UNIT_FILES,
          exclude: ["**/*.ssr.test.*"],
          globals: true,
          setupFiles: "./vitest.setup.ts",
          // Longer than the unit project's: with no pre-bundling, a file's first import of a component reads each library file by file.
          testTimeout: 15000,
          // Imported through Vite, so its own "next/server" resolves and its Convex calls are the mock's.
          server: { deps: { inline: ["@convex-dev/auth"] } },
          // No pre-bundling here. It stamps every library file's address with a version that changes when a first run's
          // bundling ends, so on GitHub, where every run is a first run, a library's files read before and after were two
          // copies: the sign-in library's provider and its hooks no longer met.
          deps: { optimizer: { client: { enabled: false } } },
          isolate: true,
        },
      },
      {
        // SERVER-RENDER SHAPE TESTS. `*.ssr.test.{ts,tsx}`, anywhere.
        //
        // This project exists because the other three CANNOT see the class of
        // defect it covers, and reported a clean pass against a deliberately
        // broken component when probed on 2026-08-31. Two independent reasons,
        // either one sufficient:
        //
        //   1. They all run happy-dom, so `window` is defined. Motion branches
        //      on that and takes its CLIENT path, applying `initial` through
        //      the DOM after mount instead of serializing it into the markup.
        //   2. `vitest.setup.ts` mocks `motion/react` wholesale, replacing
        //      every motion component with a plain element.
        //
        // So: environment "node", and NO setupFiles. Both are load-bearing.
        // The defect that prompted this shipped `<div style="opacity:0">`
        // around 90% of every public page's HTML, invisible until hydration.
        extends: true,
        test: {
          name: "ssr",
          environment: "node",
          include: ["src/**/*.ssr.test.{ts,tsx}"],
          globals: true,
          testTimeout: 10000,
          isolate: true,
        },
      },
      {
        // Component tests - React components, app, emails
        // Using happy-dom (faster than jsdom), isolated for DOM state cleanliness
        extends: true,
        test: {
          name: "components",
          environment: "happy-dom",
          include: [
            "src/components/**/*.test.{ts,tsx}",
            "src/app/**/*.test.{ts,tsx}",
            "src/emails/**/*.test.{ts,tsx}",
            "test-utils/**/*.test.{ts,tsx}",
          ],
          // See the `ssr` project below. This one mocks motion and runs a DOM,
          // so a server-render assertion here is blind by construction.
          exclude: [...ISOLATED_UNIT_FILES, "**/*.ssr.test.*"],
          globals: true,
          setupFiles: "./vitest.setup.ts",
          testTimeout: 10000,
          isolate: true, // Component tests need isolation for clean DOM state
        },
      },
      {
        // Convex integration tests - ONLY tests using convex-test
        // These require edge-runtime for database operations
        extends: true,
        test: {
          name: "convex",
          environment: "edge-runtime",
          include: [
            "convex/*.test.ts",
            "convex/__tests__/*.test.ts",
            "convex/lib/__tests__/*.test.ts",
          ],
          // Exclude pure function tests that run in unit
          exclude: [
            "convex/lib/perm/**/*.test.ts",
            "convex/lib/*.test.ts",
          ],
          globals: true,
          setupFiles: "./vitest.setup.convex.ts",
          testTimeout: 15000,
          // Isolate per file: these tests stub globals (e.g. global.fetch) and
          // run real convex-test DB contexts. Without isolation they inherit the
          // root isolate:false and share the module/global registry across files
          // in a worker, so one file's fetch stub captures another file's calls
          // (flaky call-count assertions) and pending console logs from late
          // scheduled functions race teardown (EnvironmentTeardownError).
          isolate: true,
          // convex-test runs scheduled functions AFTER the test transaction
          // closes; those fire-and-forget jobs emit console logs asynchronously.
          // Vitest's default console interception forwards logs to the main
          // thread over RPC, and a log still in flight when the worker tears down
          // throws "Closing rpc while onUserConsoleLog was pending"
          // (EnvironmentTeardownError) which flips the exit code despite all
          // tests passing. Routing console straight to the terminal (no RPC)
          // removes that race without changing any test behavior.
          disableConsoleIntercept: true,
          server: {
            deps: {
              inline: ["convex-test"],
            },
          },
        },
      },
    ],

    // Use threads pool for shared memory (faster than default forks)
    pool: "threads",

    // Disable isolation by default for speed (projects override as needed)
    isolate: false,

    // Only shuffle in CI to detect order dependencies
    sequence: {
      shuffle: !!process.env.CI,
    },

    // Fail fast
    bail: process.env.CI ? 5 : 1,

    // Global settings
    passWithNoTests: true,
    testTimeout: 10000,
  },
});
