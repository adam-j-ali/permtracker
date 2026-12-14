"use client";

import { useId, useMemo, useState } from "react";

import { Label } from "@/components/ui/label";
import { ChoiceRow } from "@/components/ui/choice-row";
import { KeepWhole } from "@/components/ui/keep-whole";
import { AFFIDAVIT_GUIDELINES, affidavitMinimum, type AffidavitRegion } from "@/lib/perm";

const REGIONS: readonly { value: AffidavitRegion; label: string }[] = [
  { value: "contiguous", label: "48 states, DC or a territory" },
  { value: "alaska", label: "Alaska" },
  { value: "hawaii", label: "Hawaii" },
];

const WHERE: Record<AffidavitRegion, string> = { contiguous: "in the 48 states", alaska: "in Alaska", hawaii: "in Hawaii" };

const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

/** The income a sponsor's Form I-864 must show, from USCIS's I-864P table for the sponsor's household and state. */
export function AffidavitIncomeCheck() {
  const sizeId = useId();
  const dutyId = useId();
  const [size, setSize] = useState(2);
  const [region, setRegion] = useState<AffidavitRegion>("contiguous");
  const [activeDuty, setActiveDuty] = useState(false);
  const need = useMemo(() => affidavitMinimum({ householdSize: size, region, activeDuty }), [size, region, activeDuty]);

  return (
    <div className="object p-5 sm:p-8">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 [&>*]:min-w-0">
        <div>
          <Label htmlFor={sizeId}>People in the sponsor&apos;s household</Label>{" "}
          <input
            id={sizeId}
            type="number"
            inputMode="numeric"
            min={2}
            max={20}
            value={size}
            onChange={(e) => setSize(Math.max(2, Math.min(20, Math.floor(Number(e.target.value) || 2))))}
            className="mt-1.5 min-h-11 w-full min-w-0 border-2 border-input bg-background px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          />{" "}
          <p className="mt-1 text-sm text-muted-foreground">The sponsor, everyone they sponsor, and the dependents the form counts.</p>
        </div>{" "}
        <ChoiceRow label="Where the sponsor lives" labelClassName="block text-sm font-semibold leading-none" options={REGIONS} value={region} onChange={setRegion} />{" "}
        <label htmlFor={dutyId} className="flex min-h-11 items-center gap-3 self-end text-base">
          <input id={dutyId} type="checkbox" checked={activeDuty} onChange={(e) => setActiveDuty(e.target.checked)} className="size-5 accent-primary" />{" "}
          <KeepWhole>{"On active duty, sponsoring a spouse or child"}</KeepWhole>
        </label>
      </div>{" "}
      <div className="mt-6 bg-tint p-4 border-2 border-border" aria-live="polite">
        <p className="text-sm font-bold"><KeepWhole>{"Yearly income the sponsor's I-864 must show"}</KeepWhole></p>{" "}
        <p className="mt-1 font-heading text-4xl font-bold tabular-nums">{usd(need.minimum)}</p>{" "}
        <p className="mt-1 text-sm text-muted-foreground">
          <KeepWhole>{`${need.percent}% of the poverty guideline for a household of ${size} ${WHERE[region]}. Assets can make up a shortfall, and a joint sponsor can sign a second I-864.`}</KeepWhole>
        </p>
      </div>{" "}
      <p className="mt-3 text-sm text-muted-foreground">
        <KeepWhole>{"An employment case needs an I-864 only when a relative who's a citizen or permanent resident filed the I-140 or owns 5% or more of the employer; a family case needs one in nearly every case. From USCIS's "}</KeepWhole>
        <a target="_blank" href={AFFIDAVIT_GUIDELINES.source.href} className="link" rel="noopener noreferrer">
          <KeepWhole>{"Form I-864P"}</KeepWhole>
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        <KeepWhole>{", in effect since March 1, 2026, matching HHS's "}</KeepWhole>
        <a target="_blank" href={AFFIDAVIT_GUIDELINES.check.href} className="link" rel="noopener noreferrer">
          2026 poverty guidelines
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        .
      </p>
    </div>
  );
}
