import Link from "next/link";
import { CaretDownIcon } from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { caseChecksPerDay } from "@/lib/sweepSchedule";

/**
 * The FAQs block: plain-English grounding at the bottom of a data page.
 *
 * WHY VISIBLE PROSE AND NOT SCHEMA. These pages assumed their reader knew
 * what a PERM wage or an audit was; most arrivals don't, and the engines
 * that quote answers read VISIBLE text (schema-only facts scored zero
 * retrievals in the best published test). So each entry is a question in
 * the reader's own words, answered in two or three self-contained
 * sentences, with the figure dated and the deeper page linked. The block
 * sits at the bottom: context for whoever needs it, out of the way of the
 * data for whoever doesn't.
 *
 * House rules for entries: the question phrased the way people search it
 * ("approved", "audit"), the official term taught in passing, every
 * statistic stamped with its window, PERM Tracker named rather than "we"
 * where the sentence stands alone.
 */

/**
 * Live figures a page hands its answers. An answer that states a count reads
 * it from here, because a count typed into prose is true only on the day it
 * was typed: in October 2026 this file still said 437,496 LCAs when the site
 * held 3,754,961. A missing figure gets an answer that says where to look.
 */
export type BasicsFigures = Record<string, string | undefined>;

export interface BasicsEntry {
  q: string;
  a: ReactNode | ((f: BasicsFigures) => ReactNode);
}

const link =
  "font-bold underline underline-offset-2 hover:text-primary";

/**
 * How the live list is built, and why a case can be missing from it: the two
 * questions every FLAG search page answers. They were a "How this works"
 * section above the FAQs (round 3, Oct 15 2026: moved in). The walk runs on
 * every full and pending pass, so the count comes from CASE_CHECKS, which
 * sweepSchedule.test.ts holds to the server's timers.
 */
function howItWorks(each: string): BasicsEntry {
  return {
    q: "How does this work?",
    a: (
      <>
        DOL numbers every filing from one running counter. This site walks it{" "}
        {caseChecksPerDay()} for new filings, then re-checks each {each}{" "}
        until DOL decides.
      </>
    ),
  };
}

function whyMissing(why: ReactNode): BasicsEntry {
  return {
    q: "Why might one case be missing?",
    a: (
      <>
        {why}{" "}
        Have the number? The{" "}
        <Link href="/perm-case-status" className={link}>
          case lookup
        </Link>{" "}
        asks DOL live, so it finds a case this list doesn&apos;t hold yet, and
        a mistyped number is worth checking first.
      </>
    ),
  };
}

export const BASICS: Record<string, BasicsEntry[]> = {
  "perm-wages": [
    {
      q: "What is a PERM salary, exactly?",
      a: (
        <>
          <KeepWhole>
            {"The annual wage an employer committed to on the ETA-9089 filing, as published in the Department of " +
              "Labor's own disclosure files. It isn't a survey estimate or a self-report. Every figure on this " +
              "page came off a federal filing, from the decided cases in DOL's published files from FY2024 on."}
          </KeepWhole>
        </>
      ),
    },
    {
      q: "Why do green-card salaries matter?",
      a: (
        <>
          A PERM filing must offer at least the prevailing wage DOL determines
          for the job and place, so these figures show what sponsorship
          actually pays by occupation. The{" "}
          <Link href="#explore" className={link}>
            filters on this page
          </Link>{" "}
          break the same data down by state and year.
        </>
      ),
    },
  ],
  "perm-employers": [
    {
      q: "Is my company still filing PERM?",
      a: (
        <>
          Search it above. Each employer&apos;s page shows filings by year and
          pending cases in the live queue, so a sponsorship pause shows up as
          filings stopping. The data records what was filed. It doesn&apos;t
          record company policy, so it can&apos;t say whether a pause ends.
        </>
      ),
    },
    {
      q: "Why does one company appear more than once?",
      a: (
        <>
          Names appear exactly as DOL prints them, and DOL prints one company
          under several legal entities and spellings. PERM Tracker links the
          spellings it can match on each employer&apos;s page, and it never
          merges federal records silently.
        </>
      ),
    },
  ],
  "perm-attorneys": [
    {
      q: "What does the law firm on a filing actually do?",
      a: (
        <>
          The firm named on a PERM filing represents the employer. It doesn&apos;t
          represent the worker, which is why applicants so often hear nothing. Your case
          number still works without them:{" "}
          <Link href="/perm-case-status" className={link}>
            check it yourself
          </Link>
          , free.
        </>
      ),
    },
    {
      q: "Do approval rates differ much between firms?",
      a: (
        <>
          Less than the rankings suggest: across the whole list they cluster
          above 99% in the FY2024-FY2026 window. One caution stated on every
          firm page: DOL prints a single practice under several spellings, so
          a big firm&apos;s true total can span more than one row.
        </>
      ),
    },
  ],
  "perm-by-state": [
    {
      q: "Is PERM faster in some states?",
      a: (
        <>
          No. DOL works one national queue, oldest filings first. The worksite
          state changes the wage and the volume, and the wait stays the same.
          The differences on this page come from industry concentration.
        </>
      ),
    },
  ],
  "perm-queue": [
    {
      q: "What does “pending” mean here?",
      a: (
        <>
          A case DOL has received and not yet decided, counted from the
          per-case status feed PERM Tracker reads from DOL {caseChecksPerDay()}. The
          front of the queue, the filing month DOL is working now, is found the
          same way: DOL stopped printing that month on October 31, 2026. DOL&apos;s
          own figures, the average days to a decision, are under{" "}
          <Link href="/perm-queue#wait" className={link}>
            how long PERM takes
          </Link>
          .
        </>
      ),
    },
    {
      q: "Why isn't my month finished when DOL has passed it?",
      a: (
        <>
          A request for information, an audit or a hold takes a case out of
          filing order into its own slower queue, so every month keeps a tail
          of open cases after DOL moves on. That split is measured on the{" "}
          <Link href="/perm-rfi-audit" className={link}>
            RFI and audits page
          </Link>
          .
        </>
      ),
    },
    {
      q: "How many PERM cases does DOL decide a day?",
      a: (
        <>
          The decisions chart on this page is the measured answer, working day by working day,
          from the per-case status feed. Output is a weekday affair with a
          strong weekly shape, which is why estimates on this site count
          business days rather than calendar ones.
        </>
      ),
    },
  ],
  "perm-cases": [
    {
      q: "Which cases can be searched here?",
      a: (
        <>
          Decided ones: everything DOL has published in its quarterly
          disclosure files, FY2024 to FY2026. A case still pending has no
          disclosure row yet. For those,{" "}
          <Link href="/perm-case-status" className={link}>
            the case status page
          </Link>{" "}
          reads the live per-case feed instead.
        </>
      ),
    },
  ],
  "perm-rfi-audit": [
    {
      q: "My case got audited. Is that bad?",
      a: (
        <>
          An audit is a request for proof. It isn&apos;t a denial. DOL asks for
          the recruitment file, and the case waits in a separate, slower queue
          while the employer answers. Most audited cases are still certified,
          and the funnel above shows the measured outcomes.
        </>
      ),
    },
    {
      q: "What's the difference between an audit and an RFI?",
      a: (
        <>
          People say &quot;audit&quot; for both, but DOL treats them
          differently. An audit review is the formal documentation check under
          20 CFR 656.20. A request for information (RFI) is a narrower
          question about one part of the filing, and DOL has leaned toward
          RFIs since 2025. Supervised recruitment is a third, rarer escalation
          with its own clock.
        </>
      ),
    },
  ],
  "pwd-cases": [
    {
      q: "What is a prevailing wage determination?",
      a: (
        <>
          <KeepWhole>
            {"Before an employer can file a PERM, it has to ask the Department of Labor what the job legally has " +
              "to pay. That request is form ETA-9141. DOL answers with a prevailing wage determination, and the " +
              "PERM offer can't come in under it. Case numbers start with"}
          </KeepWhole>{" "}
          <b className="font-bold">P-</b>. PERM Tracker holds every decided
          wage request in DOL&apos;s published files, from October 2023 to the
          end of DOL&apos;s newest file.
        </>
      ),
    },
    {
      q: "Can I look up a pending wage request?",
      a: (
        <>
          Yes. DOL answers per case for anything still moving, so a{" "}
          <b className="font-bold">P-</b> number that has no decision yet still
          resolves here, and PERM Tracker asks DOL directly if it hasn&apos;t seen
          the number before. A pending record can&apos;t show the wage itself,
          because DOL publishes that only when the case reaches a quarterly
          disclosure file. Look one up on{" "}
          <Link href="/perm-case-status" className={link}>
            case status
          </Link>
          .
        </>
      ),
    },
    {
      q: "How long does a prevailing wage determination take?",
      a: (
        <>
          DOL publishes the filing month it&apos;s currently working rather than an
          average wait, and it runs two separate queues: one for jobs priced
          from the OEWS survey and a slower one for everything else. The{" "}
          <Link href="/tools/pwd-calculator" className={link}>
            wage-request calculator
          </Link>{" "}
          reads today&apos;s published position and estimates from it, and{" "}
          <Link href="/perm-queue#wait" className={link}>
            processing times
          </Link>{" "}
          carries DOL&apos;s own figure with the date it published it.
        </>
      ),
    },
    howItWorks("request"),
    whyMissing(
      <>
        One filed today shows up after the next check. A pending one older
        than the live record has reached so far is absent until the walk gets
        there, and a decided one outside the quarterly files loaded here has no
        wage yet.
      </>,
    ),
  ],
  "lca-cases": [
    {
      q: "What is an LCA?",
      a: (
        <>
          <KeepWhole>
            {"A Labor Condition Application, form ETA-9035, is what an employer files before petitioning for an " +
              "H-1B. It commits them to a wage and a named worksite, and DOL certifies it in days rather than " +
              "months. An H-1B number starts with "}
          </KeepWhole><b className="font-bold"><KeepWhole>{"I-200"}</KeepWhole></b>.{" "}
          <b className="font-bold"><KeepWhole>{"I-201"}</KeepWhole></b> and <b className="font-bold"><KeepWhole>{"I-202"}</KeepWhole></b><KeepWhole>{" are the H-1B1 for Chile and Singapore, and "}</KeepWhole><b className="font-bold"><KeepWhole>{"I-203"}</KeepWhole></b><KeepWhole>{" the E-3 for Australians. PERM Tracker holds every LCA in DOL's disclosure files from FY2020 to the newest quarter."}</KeepWhole>
        </>
      ),
    },
    {
      q: "Is an LCA the same as an H-1B approval?",
      a: (
        <>
          <KeepWhole>
            {"No, and the gap matters. An LCA is a wage-and-worksite promise certified by the Department of " +
              "Labor. USCIS, a different agency, decides the H-1B petition itself later. A certified LCA means the " +
              "employer cleared the first step. It doesn't mean anyone has been approved to work."}
          </KeepWhole>
        </>
      ),
    },
    {
      q: "What does an LCA show that a PERM doesn't?",
      a: (
        <>
          The wage an employer offered for a specific job at a specific
          worksite, published within months rather than years, which makes it
          the freshest public read on what a sponsor pays. A{" "}
          <Link href="/perm-cases" className={link}>
            PERM filing
          </Link>{" "}
          is the permanent-residence route and takes far longer to appear. The
          two answer different questions about the same employer.
        </>
      ),
    },
    howItWorks("LCA"),
    whyMissing(
      <>
        One filed today shows up after the next check. The live record fills in
        earlier filings backwards, so an older one may not be in it yet.
      </>,
    ),
  ],
  "seasonal-cases": [
    {
      q: "What are H-2A, H-2B and CW-1?",
      a: (
        <>
          <KeepWhole>
            {"Temporary work visas. H-2A covers seasonal or temporary farm work. H-2B covers non-farm work with a " +
              "one-time, seasonal, peakload or intermittent need, usually up to nine months (20 CFR 655.6). Before " +
              "USCIS can approve either petition, the Department of Labor must certify that no qualified U.S. " +
              "workers are available and that hiring won't lower local wages (20 CFR 655.100). CW-1 is temporary " +
              "work in the Northern Mariana Islands, certified by DOL on form ETA-9142C. Numbers start with "}
          </KeepWhole><b className="font-bold">H-300</b><KeepWhole>{" (H-2A, form ETA-9142A), "}</KeepWhole><b className="font-bold">JO-A-300</b><KeepWhole>{" (the H-2A job order, ETA-790A), "}</KeepWhole><b className="font-bold">H-400</b><KeepWhole>{" (H-2B, ETA-9142B), "}</KeepWhole><b className="font-bold">C-500</b><KeepWhole>{" (CW-1), or"}</KeepWhole>{" "}
          <b className="font-bold">P-400</b> and{" "}
          <b className="font-bold">P-500</b><KeepWhole>{" (the wage request for an H-2B or CW-1 job)."}</KeepWhole>
        </>
      ),
    },
    {
      q: "How long does DOL take on an H-2A or H-2B application?",
      a: (
        <>
          <KeepWhole>
            {"The rules set the clock around the employer's date of need. An H-2A application is filed at least " +
              "45 days before it (20 CFR 655.130), DOL accepts it or sends a notice of deficiency within 7 " +
              "calendar days, and a complete application is decided no later than 30 days before the date of need " +
              "(655.141, 655.143, 655.160). An H-2B application is filed 75 to 90 days before the date of need, " +
              "and DOL answers within 7 business days (655.15, 655.31, 655.33)."}
          </KeepWhole>
        </>
      ),
    },
    {
      q: "What does a status like NOD issued or accepted, pending recruitment mean?",
      a: (
        <>
          <KeepWhole>
            {"A notice of deficiency (NOD) means DOL found something to fix. The employer has 5 business days " +
              "(H-2A) or 10 (H-2B) to send a corrected application. Accepted, pending recruitment means DOL " +
              "accepted it and the employer is now recruiting U.S. workers before the decision. The"}
          </KeepWhole>{" "}
          <Link href="/perm-case-statuses" className={link}>
            status dictionary
          </Link>{" "}
          lists every one, with the rule behind it.
        </>
      ),
    },
    {
      q: "Where do the wage and the number of workers come from?",
      a: (
        <>
          <KeepWhole>
            {"DOL's case lookup never returns them. Once a case is decided, they come from DOL's quarterly H-2A, " +
              "H-2B and CW-1 disclosure files. For an H-2A or H-2B job DOL has accepted but not yet decided, they " +
              "come from its SeasonalJobs feed. A case newer than both shows the status, employer, job title and " +
              "filing date DOL's own system reports."}
          </KeepWhole>
        </>
      ),
    },
    howItWorks("application"),
    whyMissing(
      <>
        These forms joined the live record on October 1, 2026, and it&apos;s
        still filling in earlier filings backwards. DOL&apos;s quarterly files
        reach further back. One filed today shows up after the next check.
      </>,
    ),
  ],
  "case-search": [
    {
      q: "Can I search PERM, wage requests, LCAs and H-2A, H-2B and CW-1 at once?",
      a: (
        <>
          That&apos;s what this page is for. DOL runs these programs on one
          case-number counter but publishes them in separate files, so an
          employer&apos;s record is normally split across several searches. Here
          one employer name reaches them all, and each result says which
          program it came from.
        </>
      ),
    },
    {
      q: "What can I search by without a case number?",
      a: (
        <>
          An employer name, a law firm, a worksite state or an occupation, and
          they combine: every case a firm filed in Texas for one occupation is
          a single query. DOL names the law firm on 91% of wage-request records
          and about three quarters of LCAs, so a firm search reaches all three
          programs rather than PERM alone.
        </>
      ),
    },
    {
      q: "Why do some results have no wage or law firm?",
      a: (
        <>
          Because DOL returns five fields on a case that&apos;s still moving: the
          number, the employer, the job title, the filing date and the status.
          The wage, the worksite, the occupation and the firm arrive only when
          the case is published in a quarterly disclosure file. A blank column
          on an open filing means DOL is withholding it. It isn&apos;t a gap in
          the record.
        </>
      ),
    },
  ],
  calculators: [
    {
      q: "Are these estimates or deadlines?",
      a: (
        <>
          Both live here, and they&apos;re different things. The timeline tools
          estimate from measured queues and say so, with their spread shown.
          The{" "}
          <Link href="/tools/perm-deadline-calculator" className={link}>
            deadline calculator
          </Link>{" "}
          computes the regulatory dates themselves (20 CFR 656), which
          aren&apos;t estimates at all.
        </>
      ),
    },
    {
      q: "Why does a tool sometimes refuse to answer?",
      a: (
        <>
          Because sometimes the answer is &quot;too early to say&quot;.
          A filing month DOL has barely started can&apos;t support a median,
          and a nearly-finished one is dominated by audits with a different
          clock. The tools withhold there instead of printing a confident
          wrong number. The{" "}
          <Link href="/methodology" className={link}>
            methodology page
          </Link>{" "}
          documents every rule.
        </>
      ),
    },
  ],
  "uscis-processing-times": [
    {
      q: "What is a USCIS processing time?",
      a: (
        <>
          <KeepWhole>
            {"USCIS publishes two. The processing-times page gives, per form and subtype, the months within which " +
              "most recently completed cases finished, and tells you to wait that long before asking about yours. " +
              "The quarterly performance data gives the median: the months it took to decide half the cases " +
              "finished that quarter. This page shows the median for every form, dated to its quarter, and the " +
              "processing-times figure beside it for the I-140."}
          </KeepWhole>
        </>
      ),
    },
    {
      q: "How long does an I-140 take?",
      a: (
        <>
          <KeepWhole>
            {"In USCIS's quarterly data the median I-140 decided in the third quarter of FY2026 (April to June " +
              "2026) took 3.9 months. USCIS's processing-times page gives longer figures per subtype, from a few " +
              "months for an advanced-degree professional to nearly three years for extraordinary ability, because " +
              "it measures the slow tail. The"}
          </KeepWhole>{" "}
          <Link href="/uscis-processing-times/i-140#queue" className={link}>
            <KeepWhole>{"I-140 queue page"}</KeepWhole>
          </Link>{" "}
          shows how many are pending in each category.
        </>
      ),
    },
    {
      q: "How long does an employment-based I-485 take?",
      a: (
        <>
          <KeepWhole>
            {"The median employment-based I-485 decided in April to June 2026 took 6 months, against 7 for " +
              "family-based and 25.6 for asylum-based, in USCIS's own quarterly data. Where a case is decided " +
              "matters too: the"}
          </KeepWhole>{" "}
          <Link href="/i485-by-field-office" className={link}>
            <KeepWhole>{"I-485 by field office"}</KeepWhole>
          </Link>{" "}
          page shows each office&apos;s pile.
        </>
      ),
    },
    {
      q: "Why did USCIS processing times go up or down?",
      a: (
        <>
          <KeepWhole>
            {"The median is measured over cases completed in the quarter, so a quarter in which USCIS cleared old " +
              "cases reads slower than one in which it cleared new ones, and USCIS's I-90 note says exactly that " +
              "about FY2023. Read a change together with the completions count beside it."}
          </KeepWhole>
        </>
      ),
    },
    {
      q: "Where are the DACA figures?",
      a: (
        <>
          DACA is{" "}
          <Link href="/uscis-processing-times#daca" className={link}>
            <KeepWhole>{"Form I-821D"}</KeepWhole>
          </Link>
          <KeepWhole>
            {", in the Humanitarian table under every form USCIS reports, and its work permit is with the I-765 " +
              "lines. Both pending counts include first-time requests, which USCIS accepts but doesn't process."}
          </KeepWhole>
        </>
      ),
    },
  ],
  "i485-by-field-office": [
    {
      q: "Which USCIS field office handles my I-485?",
      a: (
        <>
          Usually the one that covers your home address, but not always. Many
          employment-based applications start at the National Benefits Center,
          and some are decided there without an interview. USCIS moves others to
          a field office, and people report being sent to one that isn&apos;t
          their local office. The transfer or interview notice names yours.{" "}
          <Link href="/guides/i485-transferred-to-field-office" className={link}>
            What a transfer means
          </Link>
          .
        </>
      ),
    },
    {
      q: "How many I-485 applications are pending at USCIS?",
      a: (f) => (
        <>
          {keepWhole(f.empPending && f.quarter
            ? `USCIS's quarterly data for ${f.quarter} puts employment-based I-485 applications pending at ${f.empPending} across every office and service center${f.famPending ? `, with ${f.famPending} family-based` : ""}.`
            : "USCIS publishes the count every quarter, and the newest is at the top of this page.")}{" "}
          Your place inside that pile by
          priority date is on{" "}
          <Link href="/tools/i485-queue-position#i485-ahead" className={link}>
            your place in the green card line
          </Link>
          , from USCIS&apos;s monthly inventory.
        </>
      ),
    },
    {
      q: "What is a field office code?",
      a: (
        <>
          USCIS&apos;s three-letter code for the office (NYC for New York, SFR for
          San Francisco, NBC for the National Benefits Center). It appears on
          notices and in USCIS&apos;s own data, and this page keys every office
          by it.
        </>
      ),
    },
    {
      q: "Does a busy office mean a longer wait?",
      a: (
        <>
          Usually, but the file doesn&apos;t say by how much. It gives each
          office&apos;s pending pile and its quarter&apos;s decisions. Dividing
          them gives quarters of work at that pace, which this page shows as a
          comparison between offices. It&apos;s never a date for one case.
        </>
      ),
    },
  ],
  // The page's own questions cover what the status means and the I-485 difference.
  "i140-awaiting-visa": [
    {
      q: "How many people are waiting for an EB-2 India green card?",
      a: (f) => (
        <>
          {keepWhole(f.indiaEb2 && f.asOf
            ? `USCIS counted ${f.indiaEb2} approved petitions for India-born beneficiaries in EB-2 as of ${f.asOf}${f.indiaEb2Share ? `, ${f.indiaEb2Share} of everyone waiting in that category` : ""}, before dependents.`
            : "USCIS counts approved petitions for India-born beneficiaries in EB-2 every quarter, before dependents, and the newest count is at the top of this page.")}{" "}
          USCIS publishes the count. It doesn&apos;t publish a wait in years.
          The{" "}
          <Link href="/tools/i485-queue-position#people-ahead" className={link}>
            green card line
          </Link>{" "}
          divides it by last year&apos;s green cards, and how the cutoff has
          actually moved is on the{" "}
          <Link href="/visa-bulletin" className={link}>
            visa bulletin page
          </Link>
          .
        </>
      ),
    },
    {
      q: "Why aren't dependents counted?",
      a: (
        <>
          USCIS counts petitions, and a petition names one beneficiary. The
          visa limit counts every person, spouse and children included, so the
          visas these petitions will use is larger than the count shown.
          USCIS&apos;s note on the sheet says so, and this page repeats it rather
          than estimating a multiplier.
        </>
      ),
    },
  ],
  // USCIS's own definitions are the notes on every sheet of its I-129
  // request-for-evidence file; the live figures come from the page.
  "uscis-rfe-rates": [
    {
      q: "What is an RFE?",
      a: (
        <>
          A request for evidence: USCIS writing to the petitioner for documents
          or explanations before it decides. The petition waits until the answer
          arrives or the deadline in the RFE passes, and then USCIS approves or
          denies it.
        </>
      ),
    },
    {
      q: "How does USCIS count completions with an RFE?",
      a: (
        <>
          A completion is a petition USCIS approved or denied in the month, an
          initial decision only. It counts as a completion with an RFE if USCIS
          sent at least one RFE on it, and a petition with several RFEs counts
          once. The RFE may have been sent in an earlier month than the
          decision.
        </>
      ),
    },
    {
      q: "Does an RFE mean my petition will be denied?",
      a: (f) =>
        f.h1bApprovedAfterRfe && f.h1bApprovalRate ? (
          <>
            <KeepWhole>{"Usually not. Of the H-1B petitions USCIS decided with an RFE in"}</KeepWhole>{" "}
            {f.h1bFy} so far ({f.h1bSpan}), {f.h1bApprovedAfterRfe} were approved,
            against {f.h1bApprovalRate}<KeepWhole>{" of all H-1B petitions decided. Petitions with an RFE are approved less often than the rest, and most still are. The cards above give the same share for every visa."}</KeepWhole>
          </>
        ) : (
          <>
            Usually not: in USCIS&apos;s own counts most petitions decided with
            an RFE are approved. The cards above give the share for every visa
            and year.
          </>
        ),
    },
    {
      q: "Where are the RFE rates for green cards?",
      a: (
        <>
          <KeepWhole>
            {"USCIS doesn't publish them. Its request-for-evidence counts cover the I-129 work visa petition " +
              "alone, with nothing like them for the I-140 or the I-485. For those forms its quarterly data gives " +
              "approvals, denials and how long decisions took, on the"}
          </KeepWhole>{" "}
          <Link href="/uscis-processing-times" className={link}>
            USCIS processing times
          </Link>{" "}
          page.
        </>
      ),
    },
  ],
  // The page's own questions already explain the receipt number and why no
  // status shows yet; this block adds only what they don't.
  "uscis-case-status": [
    {
      q: "Which USCIS forms follow a PERM?",
      a: (
        <>
          <KeepWhole>
            {"The I-140 immigrant petition, filed by the employer within 180 days of the PERM certification, and " +
              "then the I-485 adjustment of status once a visa number is available. Each gets its own receipt " +
              "number. The"}
          </KeepWhole>{" "}
          <Link href="/uscis-processing-times/i-140#queue" className={link}>
            <KeepWhole>{"I-140 queue"}</KeepWhole>
          </Link>{" "}
          and{" "}
          <Link href="/tools/i485-queue-position#i485-ahead" className={link}>
            green card line
          </Link>{" "}
          pages read USCIS&apos;s published figures for those stages.
        </>
      ),
    },
  ],
};

export function PageBasics({
  page,
  figures = {},
  title = "FAQs",
  entries: given,
}: {
  page: keyof typeof BASICS | string;
  figures?: BasicsFigures;
  /** The block's heading: "FAQs" (round 3, Oct 15 2026; it read "The basics"). A page with its own question list above passes another. */
  title?: string;
  /** Entries built by the page itself (one template, many pages: the review stages), in place of `BASICS[page]`. */
  entries?: BasicsEntry[];
}) {
  const entries = given ?? BASICS[page];
  if (!entries || entries.length === 0) return null;
  return (
    <section className="mt-14 border-t-3 border-border">
      <h2 className="font-heading text-2xl font-bold">{title}</h2>{" "}
      {/* QUESTIONS VISIBLE, ANSWERS ON DEMAND. This is the answer-engine
          layer: questions phrased the way people search, each an <h3> so the
          outline carries them, with the answer in the DOM whether open or
          shut - native <details> keeps its body for every crawler, which is
          the only reason collapsing it is safe. Measured 2026-09-14: as open
          prose it was 100 to 250 words on each of twelve pages, and on the
          chart pages it was most of what remained after the captions were
          cut. The <h3> sits INSIDE the <summary> so the heading survives. */}
      <div className="mt-4 flex flex-col gap-1.5">
        {entries.map((e) => (
          <details key={e.q} className="group bg-tint">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 px-5 py-3 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary sm:px-6 [&::-webkit-details-marker]:hidden">
              <h3 className="font-heading text-base font-bold">{keepWhole(e.q)}</h3>{" "}
              <CaretDownIcon
                className="h-5 w-5 shrink-0 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
                aria-hidden="true"
              />
            </summary>{" "}
            <p className="max-w-prose px-5 pb-4 text-base leading-relaxed text-soft sm:px-6 border-t-2 border-border">
              {keepWhole(typeof e.a === "function" ? e.a(figures) : e.a)}
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}
