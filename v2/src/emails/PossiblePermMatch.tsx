/**
 * "A PERM application that may be yours": after DOL issued the wage on a PERM
 * job's prevailing wage request someone watches, DOL's record shows a PERM
 * application from the same employer for the same job title, filed since.
 *
 * DOL's live record of a pending PERM names neither the worker nor which wage
 * request it uses (the wage request appears only in DOL's file of decided
 * cases), so this is worded as a possibility from the subject line down, and it says
 * what was compared. Never "your PERM was filed". The same email tells an H-2B or CW-1 wage request's application and
 * an H-2A job order's (src/lib/stepAfter.ts), in the words convex/lib/matchWords.ts gives each. The match rules are in
 * convex/lib/pipelineMatch.ts; the sender is convex/pipelineMatches.ts.
 *
 * @module
 */

import { EmailLayout, Facts, LineLink, MainButton, Para, PartTitle, Small } from "./components";
import { matchCaveat, matchFooter, matchLead, matchTitle } from "../../convex/lib/matchWords";
import { stepOf } from "../lib/stepAfter";

export interface PossiblePermMatchProps {
  /** The wage request or job order being watched, "P-100-...". */
  pwdCaseNumber: string;
  employerName: string;
  jobTitle: string;
  /** "October 2, 2026": the day DOL's record showed the wage issued or the job order approved, or with `acted` false the order's filing. */
  since: string;
  acted: boolean;
  candidates: readonly {
    caseNumber: string;
    employerName: string;
    jobTitle: string;
    /** "October 14, 2026". */
    filedOn: string;
    /** The case's page on permtracker.app. */
    caseUrl: string;
    /** The same page, at its alert form. */
    watchUrl: string;
  }[];
  /** DOL's feed prints the watched number on these filings (convex/lib/matchWords.ts says which kinds say so). */
  named?: boolean;
  unsubscribeUrl: string;
  prefsUrl?: string;
}

export function PossiblePermMatch({
  pwdCaseNumber,
  employerName,
  jobTitle,
  since,
  acted,
  candidates,
  named = false,
  unsubscribeUrl,
  prefsUrl,
}: PossiblePermMatchProps) {
  const step = stepOf(pwdCaseNumber);
  const how = { named, count: candidates.length };
  const several = candidates.length > 1;
  const what = several ? `${candidates.length} ${step?.applicationNoun}s` : step?.application;
  return (
    <EmailLayout
      previewText={`${employerName} filed ${what} for ${jobTitle} ${step?.tie}.`}
      hero={{ title: matchTitle(pwdCaseNumber, how), tint: "blue", picture: "find" }}
      hideSettingsLink={!prefsUrl}
      settingsUrl={prefsUrl}
      settingsLabel="Email preferences"
      stopLink={{ href: unsubscribeUrl, label: `Stop emails about this ${step?.first}` }}
      footerText={matchFooter(pwdCaseNumber)}
    >
      <Para>{`${matchLead({ pwdCaseNumber, since, acted, employerName, ...how }, { explain: true })}.`}</Para>

      {candidates.map((c, i) => (
        <div key={c.caseNumber}>
          {several ? <PartTitle>{`${i + 1} of ${candidates.length}`}</PartTitle> : null}
          <Facts
            rows={[
              { label: "Case number", value: c.caseNumber, mono: true },
              { label: "Employer and job", value: `${c.employerName}, ${c.jobTitle}` },
              { label: "Filed", value: c.filedOn },
            ]}
          />
          {several ? <LineLink href={c.caseUrl}>{`Open ${c.caseNumber}`}</LineLink> : <MainButton href={c.caseUrl}>Open this case</MainButton>}
          <LineLink href={c.watchUrl}>{several ? `Watch ${c.caseNumber}` : "Watch this case"}</LineLink>
        </div>
      ))}

      <Small>Watching a case starts its own alerts, and asks you to confirm by email first.</Small>
      <Para>{matchCaveat(pwdCaseNumber, { ...how, jobTitle })}</Para>
    </EmailLayout>
  );
}

PossiblePermMatch.PreviewProps = {
  pwdCaseNumber: "P-100-26118-123456",
  employerName: "Example Systems, Inc.",
  jobTitle: "IT Project Manager Lead",
  since: "September 2, 2026",
  acted: true,
  candidates: [
    {
      caseNumber: "G-100-26286-123456",
      employerName: "Example Systems, Inc.",
      jobTitle: "IT Project Manager Lead",
      filedOn: "October 13, 2026",
      caseUrl: "https://permtracker.app/perm-case-status?case=G-100-26286-123456",
      watchUrl: "https://permtracker.app/perm-case-status?case=G-100-26286-123456#watch",
    },
  ],
  unsubscribeUrl: "https://permtracker.app/prefs/unsubscribe?token=abc&kind=case&id=sample",
} satisfies PossiblePermMatchProps;

export default PossiblePermMatch;
