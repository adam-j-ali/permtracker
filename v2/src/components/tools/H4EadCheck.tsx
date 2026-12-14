"use client";

import { useState } from "react";

import { longDate } from "@convex/lib/months";
import { Verdict } from "@/components/tools/Insight";
import { ChoiceRow } from "@/components/ui/choice-row";
import { KeepWhole } from "@/components/ui/keep-whole";
import { h4EadEligibility } from "@/lib/perm";

/**
 * Can an H-4 spouse apply for a work permit? Two questions, one per way in (8 CFR 214.2(h)(9)(iv): an approved I-140
 * for the H-1B spouse, or H-1B status past six years under AC21 106(a) and (b)). The rule is h4EadEligibility in
 * `@/lib/perm`; the times are USCIS's posted ones for the I-765 in category (c)(26), passed in by the page. Nothing
 * typed here is stored or sent.
 */

type Answer = "" | "yes" | "no";
const YES_NO = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
] as const;

export interface H4Times {
  published: string;
  rows: { key: string; name: string; months: number }[];
}

export function H4EadCheck({ times }: { times: H4Times | null }) {
  const [i140, setI140] = useState<Answer>("");
  const [ac21, setAc21] = useState<Answer>("");
  const r = h4EadEligibility({ approvedI140: i140 === "yes", ac21Extension: ac21 === "yes" });
  const settled = r.eligible || (i140 === "no" && ac21 === "no");
  const fastest = times ? [...times.rows].sort((a, b) => a.months - b.months)[0] : undefined;
  const postedOn = times ? longDate(times.published) : null;

  return (
    <div className="object mt-5 p-5 sm:p-8">
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 [&>*]:min-w-0">
        <ChoiceRow
          label={<KeepWhole>{"Does the H-1B spouse have an approved I-140?"}</KeepWhole>}
          options={YES_NO}
          value={i140}
          onChange={setI140}
        />{" "}
        <ChoiceRow
          label={<KeepWhole>{"Has USCIS extended the H-1B past six years under AC21?"}</KeepWhole>}
          options={YES_NO}
          value={ac21}
          onChange={setAc21}
        />
      </div>{" "}
      <div aria-live="polite">
        {settled ? (
          <div className="mt-5 border-t-2 border-border pt-4">
            {r.eligible ? (
              <>
                <Verdict direction="good">Can apply</Verdict>{" "}
                <p className="mt-3 max-w-3xl text-base leading-relaxed">
                  <KeepWhole>
                    {`The H-4 spouse can file the I-765 in category (c)(26), on ${
                      r.basis === "ac21" ? "the AC21 extension" : "the approved I-140"
                    }. The H-1B spouse must be in H-1B status and the applicant in H-4 status, and work starts only once the card is approved.`}
                  </KeepWhole>
                  {fastest && postedOn ? (
                    <>
                      {" "}
                      <KeepWhole>
                        {`USCIS's posted time is ${fastest.months} months ${
                          fastest.key === "with-i539" ? "filed with the H-4 extension" : "filed on its own"
                        }, as of ${postedOn}.`}
                      </KeepWhole>
                    </>
                  ) : null}
                </p>
              </>
            ) : (
              <>
                <Verdict direction="bad">Not yet</Verdict>{" "}
                <p className="mt-3 max-w-3xl text-base leading-relaxed">
                  <KeepWhole>
                    {"H-4 status alone doesn't carry a work permit. It opens once the H-1B spouse's I-140 is approved, " +
                      "or once USCIS extends the H-1B past six years under AC21."}
                  </KeepWhole>
                </p>
              </>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
