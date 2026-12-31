/**
 * What changed in the API and the assistant server, newest first. The developer page prints it, so a builder can
 * see what moved without reading a diff. Every entry is dated, and nothing here removes something version 1 sent.
 */
export interface ApiChange {
  version: string;
  /** The day it shipped, YYYY-MM-DD. */
  date: string;
  changes: readonly string[];
}

export const API_CHANGES: readonly ApiChange[] = [
  {
    version: "1.48.0",
    date: "2026-12-31",
    changes: [
      "/timelines: each step's figure now says who it leaves out. stillWaiting counts the people who began the step and report no end, stillWaitingLonger those already past p75Days, and finishedShare how many who began 6 to 18 months ago report finishing.",
      "/timelines?view=places rows carry stillWaiting.",
    ],
  },
  {
    version: "1.47.0",
    date: "2026-12-31",
    changes: [
      "A law firm's filingsLast12Months is now null: DOL names a firm only once it publishes a decided case, so its filings of the last year can't be counted.",
      "Law firms carry decidedInNewest12Months: the cases DOL decided in the 12 months to the newest day its published files hold.",
      "/records/{list}: a text filter value in double quotes matches the whole value rather than any part of it, and \"\" matches the rows with no value.",
    ],
  },
  {
    version: "1.46.0",
    date: "2026-12-31",
    changes: ["/cases now carries notes: what a filter only DOL's quarterly files can answer leaves out, with the day they run through."],
  },
  {
    version: "1.45.0",
    date: "2026-12-31",
    changes: [
      "/employers/{slug} and the employer search now carry medianAnnualWage, the median wage offered on the employer's PERM filings; get also says it in a sentence, medianOfferedWage.",
      "/consulates and /place now carry status: null while a post holds immigrant visa interviews; State's position and where it sends the cases once a post doesn't.",
      "/uscis/processing-times by ZIP or state: Houston's asylum office names San Antonio too, its added interview location since May 28, 2026.",
      "/wages/lca takes employer, an employer page's slug: the quarter, middle and three-quarter yearly wage it offered H-1B workers for the job, and the answer now carries employer, employerName, fromFiscalYear and toFiscalYear.",
    ],
  },
  {
    version: "1.44.0",
    date: "2026-12-31",
    changes: ["/courts: each court now carries closed. Null while it's open; its last day, where its cases went and EOIR's notice once it has closed.",
      "/uscis/premium now carries refundsForMissedClock: DHS's own count of premium fees refunded a year, by form.",
    ],
  },
  {
    version: "1.43.0",
    date: "2026-12-31",
    changes: [
      "Each month of a consulate's monthlyIssuances now carries its total, beside the visas by category.",
      "/timelines: an I-140 group's rfeShare is now of the petitions decided in its window whose source asks everyone, with rfeOf saying how many. Posts mention an RFE only when one came, and had read as 100% for some groups.",
    ],
  },
  {
    version: "1.42.0",
    date: "2026-12-31",
    changes: [
      "/cases asked by law firm now carries lawFirmsThrough: the newest decision in DOL's files, past which no case names its firm.",
      "One word sent as firm now means the firm whose name starts with it. \"Fragomen\" had matched a stray spelling with some 50 cases.",
      "wageMin and wageMax are whole numbers in the find_cases tool too, which had refused a wage sent as a number.",
    ],
  },
  {
    version: "1.41.0",
    date: "2026-12-30",
    changes: [
      "A new endpoint, /uscis/account-updates: how often updates come in a USCIS account, silent ones and codes, what came next and how many came before an approval, by form, office, center, category, country or code. Assistants get it from get_uscis_figures with about: account_updates.",
      "sourceUrl on /visa-bulletin is always an address: State's own page for that month, or its list of bulletins.",
      "A service center asked for on its own (NSC, TSC and the rest) now says USCIS posts one time for its service centers together, under SCD.",
      "asOf on /wages/lca now gives the day DOL's H-1B files run through.",
    ],
  },
  {
    version: "1.40.0",
    date: "2026-12-30",
    changes: [
      "A new record list, layoff-two-years: employers that filed PERM applications within two years of a WARN layoff notice, by state and region.",
    ],
  },
  {
    version: "1.39.0",
    date: "2026-12-30",
    changes: [
      "A decided PERM case that was mailed to DOL now gives the day it was filed, from DOL's case status service. DOL's quarterly file gives the day it was typed in, up to ten months later. daysToDecision counts from the filing day.",
    ],
  },
  {
    version: "1.38.0",
    date: "2026-12-30",
    changes: [
      "Three new date calculations, each a POST with a JSON body because it describes one person: POST /dates/asylum_clock (the asylum work permit clock), POST /dates/unlawful_presence (the 3 and 10-year bars) and POST /dates/job_change (what a layoff or a move does to a green card case). Assistants get them from calculate_date.",
      "A new endpoint, /lookup/form: which USCIS form to file, one question at a time. No key needed. Assistants get it from look_up, what=uscis_form.",
      "Two new record lists, layoff-years and layoff-employers: what employers answered to the layoff question on their PERM applications.",
    ],
  },
  {
    version: "1.37.0",
    date: "2026-12-30",
    changes: [
      "/uscis/processing-times takes zip and state for the USCIS field and asylum offices that serve a place, and with a form and no office it answers filing: the edition date and the filing fees.",
      "/dates/citizenship_trips counts days in the US against the N-400's residence and presence rules from trips abroad. Assistants get it from calculate_date.",
      "/consulates answers who waits at the National Visa Center (waitingList), State's own words to the court, and what it has said about second interviews for cases refused under the 75-country pause.",
    ],
  },
  {
    version: "1.36.0",
    date: "2026-12-29",
    changes: [
      "/uscis/receipt-months has a new field for the I-485, monthsAheadByFiledWith: monthsAhead again for the cases filed with an I-130, with an I-140 and on their own, each from that group alone. It appears once the groups are told apart. monthsAhead is still every I-485's.",
    ],
  },
  {
    version: "1.35.0",
    date: "2026-12-29",
    changes: [
      "/uscis/receipt-months sends a note for the I-485: from March 2025 on its filing months hold many more refugee, asylum and Cuban cases, so more of each is still open, and it isn't the odds for a family or job case.",
      "The assistant server shortens its longest answers to what a chat can hold and says what it left out. The API's answers stay whole.",
    ],
  },
  {
    version: "1.34.0",
    date: "2026-12-29",
    changes: [
      "A new endpoint, /uscis/next-codes: after a code in a USCIS account, what usually came next in other people's, with the people and typical days. Assistants get it from get_uscis_figures with about: next_codes.",
      "A new endpoint, /airport-waits: passport control waits at US airports, and for one airport the usual wait by arrival hour, on one weekday if asked. Assistants get it from get_consulates with airport.",
      "A new endpoint, /programs: where the diversity visa, refugee admissions and humanitarian parole programs stand, with the day each was read, and refugee admissions against the ceiling. Assistants get it from get_consulates with program.",
      "/uscis/processing-times takes visa (o1, l1, e2, tn, p1, r1, student, b2 or reentry) for one visa class's posted times, and with form it has a new field, decisions: how many of the form USCIS approved in its newest quarter and how many of the cases we checked were asked for evidence.",
    ],
  },
  {
    version: "1.33.0",
    date: "2026-12-29",
    changes: [
      "A new endpoint, /uscis/n400: the N-400 at each USCIS field office, with the time USCIS posts, who's waiting, how many come in and are decided a month, and when half of the people filing now are likely decided. With filed, when everyone who filed that month is likely decided at three speeds the office has really worked at. Assistants get it from get_uscis_figures with about: n400.",
    ],
  },
  {
    version: "1.32.0",
    date: "2026-12-29",
    changes: [
      "A new endpoint, /border-waits: CBP's wait at each US land crossing with Canada and Mexico with CBP's day and hour, and for one crossing every lane, the usual wait by hour today and the crossings nearby. Assistants get it from get_consulates with crossing, and the lists /records/border-waits and /records/border-wait-hours hold the same.",
    ],
  },
  {
    version: "1.31.0",
    date: "2026-12-29",
    changes: [
      "/uscis/receipt-months has a new field, monthsAhead: for the I-485, I-130, I-140, I-765, I-751 and other forms where the sum holds, how many of everyone who filed in a month are decided now, how many are likely to be three, six and twelve months from now at USCIS's newest pace, and the month half are likely decided. It prints how far off the same sum is against older filing months. Assistants have it in get_receipt_sample, by month.",
    ],
  },
  {
    version: "1.30.0",
    date: "2026-12-28",
    changes: [
      "A new endpoint, /dates/{calculation}: a filing date or deadline from your own dates, by the same rules as the calculators on the site: the PERM filing window, wage determination validity, audit letter and USCIS evidence request answers, F-1 cap-gap, the I-751 window, green card renewal, the earliest N-400 day, a work permit's automatic extension and the annual asylum fee. Each answer names its rules and isn't legal advice. Assistants get it from the new tool calculate_date.",
      "New endpoints /groups/{kind} and /groups/{kind}/{slug}: PERM decisions by worksite city, by industry and by country of citizenship. Assistants get them from search_perm_records and get_perm_record with kind set to city, industry or country.",
      "/groups/state and /groups/state/{name or code}: PERM decisions by worksite state, the figures on /perm-by-state, with each state's denial rate and biggest occupations and employers. Assistants get them with kind set to state.",
      "POST /dates/cspa_age, with its dates in a JSON body so a date of birth is never in an address: whether a child still counts as under 21 for a parent's green card (the Child Status Protection Act), from the dates on the family's notices and every visa bulletin held. It says which bulletin month it used, asks by name for anything the answer turns on, and isn't legal advice. Assistants get it from calculate_date.",
      "The assistant tool get_case takes caseNumbers, up to 25 at once, each answered or said not found. With a key, each different number counts as one call.",
    ],
  },
  {
    version: "1.29.0",
    date: "2026-12-27",
    changes: [
      "A new endpoint, /uscis/asylum: the I-589s waiting at each asylum office and what each office did, up to December 31, 2024, the last day USCIS has published by office. It also has how long each step took for people who shared an asylum timeline, as totals alone, null while too few have shared. Assistants have the same in get_uscis_figures, with about set to asylum.",
      "The list /records/uscis-asylum-offices has the same office counts as rows, one for each office and day.",
    ],
  },
  {
    version: "1.28.1",
    date: "2026-12-27",
    changes: [
      "/uscis/receipt-blocks, /uscis/receipt-blocks/{block} and /uscis/receipt-months: our descriptions called receipt numbers that start with IOE online filings. USCIS gives them to some cases filed on paper too, so the descriptions now say IOE numbers. The series value is still online. No figure changed.",
    ],
  },
  {
    version: "1.28.0",
    date: "2026-12-26",
    changes: [
      "/queue: each day in perm.decidedByDay has closed, true on a weekend, a federal holiday or a day DOL closed by executive order, so a low count isn't read as a slowdown. perm.closedToday says it in one sentence when DOL is closed today, and is null when it's open.",
    ],
  },
  {
    version: "1.27.0",
    date: "2026-12-26",
    changes: [
      "/timelines: overview.sources counts the reported cases by kind of place (group chats, online forums, shared spreadsheets and trackers, PERM Tracker), where it named each place. The shape is the same, and no other figure changed.",
    ],
  },
  {
    version: "1.26.0",
    date: "2026-12-25",
    changes: [
      "A new endpoint, POST /uscis/receipt-status: the last status we saw for one USCIS receipt number, with the day we checked it and a link to USCIS's own page. Send the number in the body, one a request. It has its own daily count: 25 on Free, 200 on Plus. Assistants connected with a key have it as get_receipt_status.",
      "POST /webhooks with an address and events you already have answers a 200 with that endpoint's id and existing: true, where it was a refusal. It never sends the secret again.",
      "POST /webhooks/{id}/rotate-secret is new: a new signing secret for an endpoint, shown once. Deliveries are signed with the old secret too for 24 hours, so nothing is refused while you change it. GET /webhooks gives each endpoint's previousSecretUntil.",
      "Every GET that reads public records now carries an ETag. Send it back in If-None-Match, and if the answer hasn't changed you get a 304 with no body. It counts against the minute, never the day or the month. A case asked with live=1 has no ETag.",
    ],
  },
  {
    version: "1.25.0",
    date: "2026-12-25",
    changes: [
      "POST /cases/batch is new: up to 25 DOL case numbers in one request, any mix of programs, each answered as /cases/{caseNumber} answers it. A bad number never fails the rest. Each different number counts as one call against the day and the month.",
      "Webhook deliveries can be read and sent from the API: GET /webhooks/{id}/deliveries lists the last 30 days, POST /webhooks/{id}/deliveries/{deliveryId}/resend sends one again, and POST /webhooks/{id}/test sends a test event.",
    ],
  },
  {
    version: "1.24.0",
    date: "2026-12-24",
    changes: [
      "/uscis/decisions gains approvalWaits: the median days each week's approvals had waited since USCIS received them, with its 95% range, for the few forms where our sample matches USCIS's own quarterly counts. Null for every other form. unreadable names a part that couldn't be read. Assistants have the same in get_uscis_figures.",
      "/uscis/decisions?form=I-821D gains filingWeeks: how many of the DACA requests USCIS received each week are approved or still waiting, how many were approved within 30, 60 and 90 days, and which filing months each week's approvals came from. Null for every other form.",
      "/uscis/decisions?form=I-130 and ?form=I-129F gain filedMonths: how many of the cases filed each month are approved, ended another way or still open, what became of them in the last 28 finished days, and, for the I-129F, how long each month's approvals had waited since July 2026. Null for every other form. Assistants have the same in get_uscis_figures.",
      "/uscis/decisions and /uscis/month-so-far: our counts were described as online cases only. They've always held the paper receipt numbers we check too, and the descriptions now say so. No figure changed.",
      "/uscis/decisions gains byReceiptLetters: a form's decisions in the last 28 finished days by the letters on the receipt (IOE, SRC, LIN and the rest), with the approved share, its margin and how often the cases were asked for evidence. Assistants have the same in get_uscis_figures.",
      "/uscis/decisions gains dailyMoves: what our sample saw USCIS do on each finished day, by kind (approved, ended, evidence, appointments, cards, moved on), with paperwork counted apart. Assistants have the same in get_uscis_figures.",
      "/uscis/decisions gains paceNote: set while USCIS has stopped or slowed approving a form, and for ten working days after it starts again, with the working days it lasted and what they usually bring. Assistants have the same in get_uscis_figures.",
    ],
  },
  {
    version: "1.23.0",
    date: "2026-12-24",
    changes: [
      "/cases and /cases/{caseNumber} gain i140FileBy on a certified PERM: the last day to file the I-140, once DOL's file dates the certification. The cases export has it as its last column, i140_file_by. Assistants have the same in find_cases and get_case.",
      "/consulates gains visaStatuses: what each status on the State Department's visa status page (CEAC) means and what to do next, for immigrant and K visas and for every other kind. Assistants have the same in get_consulates.",
      "nationalVisaCenter in /consulates gains answeringInquiriesSentOn and answeringDaysBehind, and the list /records/nvc-timeframes has the same: the day of the questions the National Visa Center is answering.",
    ],
  },
  {
    version: "1.22.0",
    date: "2026-12-23",
    changes: [
      "A new endpoint, /uscis/h1b-limit: the day six years of H-1B status end and the last day to file the PERM, from your own dates, with days abroad added back and a filing day checked against the 365 days. Assistants get it from get_uscis_figures with about: h1b_limit.",
      "/visa-bulletin/uscis-charts keeps every month since October 2026 instead of only the months USCIS's page states now, and the same answers are a list in /records/uscis-filing-charts.",
    ],
  },
  {
    version: "1.21.0",
    date: "2026-12-23",
    changes: [
      "The policy feed's list, /records/policy-notices, gives each notice's official address as sourceUrl. Filter it by source, agencies, type and the day it was published, newest first; the Labor Department appeals board's decisions are in it (source=balca). Assistants have the same in search_records.",
    ],
  },
  {
    version: "1.20.0",
    date: "2026-12-23",
    changes: ["/timelines gains beside, the filings outside the employer's road that people reported: OPT and STEM OPT work permits, H-4 papers, I-539s and evidence requests. Assistants have the same in get_timelines."],
  },
  {
    version: "1.19.0",
    date: "2026-12-23",
    changes: ["/consulates gains entryProclamation, the countries whose nationals the entry proclamation restricts and the day the list was checked, and seventyFiveCountries, the immigrant visas issued each month to nationals of the 75 countries State refused from January 2026, beside everyone else."],
  },
  {
    version: "1.18.0",
    date: "2026-12-23",
    changes: ["/wages/levels gains h1bLottery: how many times each wage level is entered in the H-1B cap lottery, and DHS's estimated chance of selection at it. Assistants have the same."],
  },
  {
    version: "1.17.0",
    date: "2026-12-22",
    changes: [
      "/records lists every list of records the site's search holds, and /records/{list} reads one as rows or as counts grouped by up to four fields. The assistant gets them as search_records.",
      "/timelines takes view=places: with step, that step's count, middle wait and 9 in 10 at every office, service center and consulate; with office, center or consulate, every step there. A place under five cases has null days. Assistants have the same in get_timelines.",
    ],
  },
  {
    version: "1.16.0",
    date: "2026-12-22",
    changes: [
      "A new endpoint, /uscis/decisions: how many of a form's cases USCIS approved and denied over any time frame, with our count and USCIS's own monthly report kept apart. Assistants get it from get_uscis_figures with about: decisions.",
      "/employers/{slug} and /uscis/rfe-rates take time: the last 1, 2, 3, 6 or 12 months, one month, your own two days, or all of it, counted by whole months, in a new period part. Assistants have the same in get_perm_record and get_uscis_figures.",
      "A new endpoint, /uscis/figures?family=: USCIS's quarterly DACA, TPS, U visa, T visa, VAWA, juvenile (SIJ), waiver and EB-5 figures, one family a call. A count USCIS withheld is null with its mark, and a petition count printed once says early. Assistants get it from get_uscis_figures with about: quarterly.",
    ],
  },
  {
    version: "1.15.0",
    date: "2026-12-22",
    changes: [
      "A new endpoint, /uscis/i130: where USCIS held the waiting I-130s at each of the last four quarter ends, service centers against field offices, and each office's newest quarter with how many it decided for every 100 waiting. Assistants get it from get_uscis_figures with about: i130.",
      "/uscis/processing-times gives each time's figure in USCIS's posting before (previousMonths, from previousPostedOn), so you can say whether it went up or down.",
      "/uscis/month-so-far gains weekAgainstLast: the approvals and denials of the newest seven days beside the seven before.",
      "/timelines gains averageDays, nineInTenDays and withinMonths on every step: the average, the days nine in ten took or less, and how many of the same cases finished within 1, 2, 3, 6 and 12 months.",
      "/timelines takes step and time, for one step's figure over any time frame: the last 1, 2, 3, 6 or 12 months, one month, your own two days, or all of it. countedBy picks the day a case finished the step or started it. Assistants have the same in get_timelines.",
      "/consulates gains nationalVisaCenter: the day the National Visa Center is working through for new cases and for documents, and how many days behind each is.",
    ],
  },
  {
    version: "1.14.0",
    date: "2026-12-22",
    changes: [
      "The consulate endpoints cover the consulates that issue work, student and visitor visas alone, such as Hyderabad and Chennai: the list gains workVisaPosts, and one consulate gains issuesImmigrantVisas and nextInterviews, State's wait for the next interview. Both gain administrativeProcessing, how long a 221(g) lasted as people reported it, null until enough have.",
    ],
  },
  {
    version: "1.13.0",
    date: "2026-12-22",
    changes: [
      "A new endpoint, /uscis/month-so-far: how many of one form's online cases USCIS has approved and denied this month, by the date on its own notice, with the pace per working day and the months the approved cases were filed in. Assistants get it from get_uscis_figures with about: month_so_far.",
    ],
  },
  {
    version: "1.12.0",
    date: "2026-12-22",
    changes: [
      "The assistant server at /mcp lists 15 tools instead of 34, in a tenth of the words. Tools that answer the same kind of question are one now: search_perm_records, get_perm_record, get_wages, get_receipt_sample, get_uscis_figures, get_consulates, get_courts and look_up. A call under any older name is still answered. The endpoints and the SDKs are unchanged.",
    ],
  },
  {
    version: "1.11.0",
    date: "2026-12-22",
    changes: [
      "New endpoints /courts, /courts/{slug}, /judges and /judges/{slug}: each immigration court's and judge's figures from EOIR's case file, counts and shares only. Assistants get them as list_courts, get_court, list_judges and get_judge.",
      "/consulates and /consulates/{slug} have interviewPause: the worldwide pause on immigrant visa interviews, since when, State's sources and the day they were last read. Null once interviews resume.",
      "/consulates has refusalsWorldwide: State's count of visa refusals by ground for its newest fiscal year, for every post together, never one consulate's figure.",
      "/consulates/{slug} has k1Visas: the K-1 fiancé(e) visas the post issued each month, from State's monthly tables. It's a count, with no wait estimate. Assistants get the same through get_consulate.",
    ],
  },
  {
    version: "1.10.0",
    date: "2026-12-22",
    changes: [
      "/estimate takes an H-2A, H-2B or CW-1 application's number (H-300-, H-400-, C-500-...) and gives the date and range its own page shows, with how often that range held on applications DOL has finished. Where the test doesn't support a date, or DOL is past its first decision, note says why.",
      "A new endpoint, /uscis/premium: premium processing's clock, fee and what starts it for every filing that can have it, with how often USCIS met the clock in our sample. Assistants get it as get_uscis_premium.",
      "A new endpoint, /wages/levels: DOL's four prevailing wage levels for an occupation in each wage area of a state. Assistants get it as get_wage_levels.",
      "/queue has seasonal: the H-2A, H-2B and CW-1 applications waiting, by filing month, and why DOL gives no month for each.",
    ],
  },
  {
    version: "1.9.0",
    date: "2026-12-22",
    changes: [
      "A new endpoint, /wages/lca: what employers offered in certified H-1B LCAs for one occupation, by state and fiscal year. Assistants get it as get_lca_wages.",
      "/estimate takes a PERM wage request's number (P-100-...) too, and gives the date the request's own page shows: a day with its range, or a new kind, month, with estimatedMonth when only a month can be given. Assistants get it through estimate_decision.",
    ],
  },
  {
    version: "1.8.0",
    date: "2026-12-22",
    changes: [
      "decisionDate in /cases is DOL's own day and nothing else. For a case DOL has decided and no file dates yet, it could hold the day our check first saw the decision; that day is now its own field, firstSeenDecided. The cases export has it as a column of its own, decision_first_seen.",
    ],
  },
  {
    version: "1.7.0",
    date: "2026-12-22",
    changes: [
      "A new endpoint, /uscis/rfe-rates: how often USCIS sent a request for evidence before deciding a work visa petition (Form I-129), by visa and fiscal year since FY2015, and by month for one visa. Assistants get it as get_uscis_rfe_rates.",
    ],
  },
  {
    version: "1.6.0",
    date: "2026-12-22",
    changes: [
      "A new endpoint, /lookup/answer: send a question in plain words and get the page, and the section on it, that answers it, with the other questions answered for the same step. No key needed. Assistants get it as lookup_answer.",
    ],
  },
  {
    version: "1.5.0",
    date: "2026-12-21",
    changes: [
      "/cases finds a case by more than its employer, job, law firm and filing days: the worksite's state (and city, beside another ask), the days DOL decided it (decidedFrom, decidedTo), the yearly wage (wageMin, wageMax) and an order (sort), alone or together. program also takes h2a, h2b or cw1 for one seasonal program alone. Assistants get the same through find_cases.",
    ],
  },
  {
    version: "1.4.0",
    date: "2026-12-14",
    changes: [
      "A new endpoint, /uscis/processing-times: USCIS's processing times as its page posts them, by form, kind of filing and office, with the receipt date before which a case may ask about itself. Send office for every posting of each time since March 2022. Assistants get it as get_uscis_processing_times.",
      "A new endpoint, /visa-bulletin/uscis-charts: which visa bulletin chart USCIS accepts I-485 filings by, employment-based and family-sponsored, for each month its notice states. Assistants get it as get_uscis_filing_charts.",
    ],
  },
  {
    version: "1.3.0",
    date: "2026-11-30",
    changes: [
      "Receipt alerts and block follows on /watches: send receipt (a USCIS receipt number) or block (a receipt block, with form for one form's cases) to ask for the site's own email alerts, sent to your account's confirmed address once you click the link we email it. The watches list carries them as receipts and blocks, each on or pending, and DELETE /watches/{id}?kind=receipt or kind=block stops one.",
      "Two webhook events for them: receipt.status_changed when USCIS changes the status of a receipt your account's confirmed alerts watch, and receipt_block.updated when a block it follows has news. Each goes to your endpoints that ask for it, signed like the rest, beside the email. The OpenAPI document now describes the body of every webhook event under webhooks.",
      "/uscis/receipt-blocks/{block} takes paper receipt blocks too (EAC359021, SRC25304) by the site's one block rule. Every block now carries every case checked there by status (checked: every form together, then each form with at least 30 cases), and online blocks the employment-based I-485s apart from the rest (employmentBasedI485). A block with counts and no estimate says so in countsNote. Every field 1.2 sent is still there.",
      "A new endpoint, /uscis/step-times: how long each USCIS step takes, from the receipts the sample watched move, by form and by office. Assistants get it as get_uscis_step_times.",
      "/timelines takes basis=family with office, for an office's family-based cases, kept apart from its employment-based ones. Each answer names its basis.",
    ],
  },
  {
    version: "1.2.0",
    date: "2026-11-25",
    changes: [
      "USCIS's own figures: /uscis/i140 (the newest quarter by subtype, eight quarters by category, processing times, and approved petitions waiting for a visa number) and /uscis/i485 (the newest quarter by office, the pending employment-based inventory, and processing times).",
      "The sample of USCIS receipt numbers, as estimates with a 95% margin: /uscis/receipt-blocks gives the share approved in each block, /uscis/receipt-blocks/{block} every status group in one block, and /uscis/receipt-months the shares by receipt month. Counts and shares only: no receipt number is ever sent.",
      "Consulates: /consulates lists each one's immigrant visa interview line and its issuances in the newest 12 months, and /consulates/{slug} gives one's history and monthly issuances.",
      "The timelines people reported: /timelines, for everyone or for one USCIS office or consulate. Self-reported, counts and medians only.",
      "The estimates' own record: /accuracy.",
      "Each comes to assistants as a tool of the same name: get_receipt_blocks, get_receipt_block, get_receipt_months, get_uscis_petitions, get_uscis_adjustments, list_consulates, get_consulate, get_timelines and get_accuracy.",
    ],
  },
  {
    version: "1.1.0",
    date: "2026-11-14",
    changes: [
      "The OpenAPI document names every operation (operationId), groups them by tag, types every parameter with an example, and publishes each answer's schema with an example.",
      "Errors are RFC 9457 problem documents (application/problem+json) with type, title, status, detail and code. The error object version 1.0 sent is still inside, unchanged.",
      "The assistant server offers one tool per read operation, named after it: get_case, find_cases, estimate_decision, get_queue, get_visa_bulletin, search_employers, get_employer, search_law_firms, get_law_firm, search_occupations, get_occupation, lookup_employer and lookup_soc. Calls under the old names are still answered.",
      "Tools return typed output (structuredContent) beside the text, and each tool publishes the full shape of its answer.",
      "An address under /v1 that isn't an endpoint answers 404 as JSON (unknown_endpoint), where it used to get the site's HTML page.",
      "A caller asking too fast, or arriving while the server is full, gets the same error shape as every other refusal (rate_limited, unavailable). That reply used to carry `error` as a word.",
      "A new endpoint, /health, says the API is up. No key.",
      "The X-API-Key header is documented beside Authorization: Bearer.",
    ],
  },
  {
    version: "1.0.0",
    date: "2026-10-02",
    changes: ["The first version: cases, estimates, the queue, the visa bulletin, and employers, law firms and occupations, as JSON and as assistant tools."],
  },
];
