"use client";

import { useId, useState } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";

import { NewTabLink } from "@/components/ui/new-tab-link";
import { useOccupationBasis } from "@/hooks/useOccupationBasis";
import { checkRequirements, requirementsText } from "@/lib/requirementsCheck";
import { DEGREE_LABELS, type Degree } from "@/lib/wageLevelEstimate";

const DEGREES = Object.keys(DEGREE_LABELS) as Degree[];
const FIELD = "min-h-11 w-full min-w-0 max-w-md border-2 border-input bg-background px-2 text-base";

/**
 * The requirements check on a PERM case's job card (src/lib/requirementsCheck.ts says what it checks). The degree and
 * experience are answered here and stay on the page: nothing is saved to the case or sent anywhere. Information, never
 * a finding. DOL's table is read only once the box is opened.
 */
export function RequirementsCheckBox({ soc }: { soc: string }) {
  const id = useId();
  const [opened, setOpened] = useState(false);
  const basis = useOccupationBasis(opened ? soc : null);
  const [picked, setPicked] = useState("");
  const [degree, setDegree] = useState<Degree>("bachelor");
  const [experience, setExperience] = useState("0");
  const [language, setLanguage] = useState(false);

  const usable = basis.kind === "ready" ? basis.rows.filter((r) => r.jobZone !== null) : [];
  const row = usable.find((r) => r.onetCode === picked) ?? usable[0];
  const months = experience.trim() === "" ? Number.NaN : Number(experience);
  const check = row?.jobZone && months >= 0 && months <= 600 ? checkRequirements(row.jobZone, degree, months) : null;

  return (
    <details className="group mt-3 border-t border-border/40 pt-1" onToggle={(e) => e.currentTarget.open && setOpened(true)}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-base font-bold [&::-webkit-details-marker]:hidden">
        <CaretDownIcon aria-hidden="true" weight="bold" className="size-4 shrink-0 group-open:rotate-180 transition-transform duration-200 motion-reduce:transition-none" />
        <span>Check the job&apos;s requirements against DOL&apos;s limit</span>
      </summary>{" "}
      {basis.kind === "loading" ? (
        <p className="mt-2 text-base text-muted-foreground">Reading DOL&apos;s occupation table…</p>
      ) : basis.kind === "error" ? (
        <p className="mt-2 text-base" role="alert">{basis.message}</p>
      ) : !row ? (
        <p className="mt-2 text-base text-muted-foreground">DOL&apos;s table gives no Job Zone for this code, so there&apos;s no limit to check against here.</p>
      ) : (
        <div className="mt-2 grid grid-cols-1 gap-4 [&>*]:min-w-0">
          {usable.length > 1 ? (
            <label className="grid grid-cols-1 gap-1 text-base [&>*]:min-w-0">
              <span className="font-bold">Closest occupation</span>{" "}
              <select className={FIELD} value={row.onetCode} onChange={(e) => setPicked(e.target.value)}>
                {usable.map((r) => (
                  <option key={r.onetCode} value={r.onetCode}>{`${r.title} (Job Zone ${r.jobZone})`}</option>
                ))}
              </select>
            </label>
          ) : null}{" "}
          <label className="grid grid-cols-1 gap-1 text-base [&>*]:min-w-0">
            <span className="font-bold">Degree the job requires</span>{" "}
            <select className={FIELD} value={degree} onChange={(e) => setDegree(e.target.value as Degree)}>
              {DEGREES.map((d) => (
                <option key={d} value={d}>{DEGREE_LABELS[d]}</option>
              ))}
            </select>
          </label>{" "}
          <label className="grid grid-cols-1 gap-1 text-base [&>*]:min-w-0" htmlFor={`${id}-months`}>
            <span className="font-bold">Months of experience the job requires</span>{" "}
            <input id={`${id}-months`} type="number" inputMode="numeric" min={0} max={600} step={1} className={`${FIELD} max-w-40 tabular-nums`} value={experience} onChange={(e) => setExperience(e.target.value)} />
          </label>{" "}
          <label className="flex min-h-11 items-center gap-3 text-base">
            <input type="checkbox" className="size-5 shrink-0 accent-primary" checked={language} onChange={(e) => setLanguage(e.target.checked)} />
            A language other than English
          </label>{" "}
          <div aria-live="polite" className="space-y-2 text-base">
            <p className="font-bold">
              {check ? `${check.verdict === "over" ? "Over DOL's limit. " : ""}${requirementsText(check, degree)}` : "Type the months of experience, from 0 to 600."}
            </p>{" "}
            {language ? <p>A language requirement always needs its business necessity documented, whatever the occupation.</p> : null}
          </div>{" "}
          <p className="text-sm text-muted-foreground">
            The limit is the top of Job Zone {row.jobZone} (20 CFR 656.17(h)). DOL counts a bachelor&apos;s as 2 years, a
            master&apos;s as 4 and a doctorate as 7. DOL also asks whether each requirement is normal for the occupation and the
            employer&apos;s real minimum, which this can&apos;t check. Your answers aren&apos;t saved. This is general
            information, and PERM Tracker isn&apos;t a law firm.{" "}
            <NewTabLink href="https://www.ecfr.gov/current/title-20/chapter-V/part-656/subpart-C/section-656.17">Read the rule</NewTabLink>
          </p>
        </div>
      )}
    </details>
  );
}
