"use client";

import { useId, useState } from "react";

import { RingChart, RingFigure, type RingPart } from "@/components/data/RingChart";
import { ChoiceRow, type ChoiceRowOption } from "@/components/ui/choice-row";
import { keepWhole } from "@/components/ui/keep-whole";
import { formatDollars } from "@/lib/format";
import { h1bPetitionFees, type H1bEmployerKind, type H1bEmployerSize, type H1bFees, type H1bFiling } from "@/lib/h1bPetitionFees";

const FILINGS: readonly ChoiceRowOption<H1bFiling>[] = [
  { value: "new", label: "First H-1B, or a new employer" },
  { value: "first-extension", label: "First extension, same employer" },
  { value: "later-extension", label: "Later extension, same employer" },
];
const SIZES: readonly ChoiceRowOption<H1bEmployerSize>[] = [
  { value: "over-25", label: "Over 25" },
  { value: "up-to-25", label: "25 or fewer" },
];
const KINDS: readonly ChoiceRowOption<H1bEmployerKind>[] = [
  { value: "company", label: "A company" },
  { value: "nonprofit", label: "A nonprofit" },
  { value: "exempt", label: "A nonprofit school or research group" },
];
const KIND_NOTE: Partial<Record<H1bEmployerKind, string>> = {
  nonprofit: "Tax-exempt under section 501(c)(3).",
  exempt:
    "Also a public or nonprofit college, a nonprofit tied to one, a government research organization, and a nonprofit that trains students in clinical work.",
};

/** What each fee is, or why it isn't due, for the petition picked. */
function partsOf(fees: H1bFees, filing: H1bFiling, kind: H1bEmployerKind): RingPart[] {
  return [
    { key: "training", label: "Training fee (ACWIA)", value: fees.training, note: fees.training ? "The worker can't pay any part of it" : kind === "exempt" ? "This kind of employer doesn't pay it" : "Not due after the first extension" },
    { key: "form", label: "Form I-129", value: fees.form, note: "The petition's own fee" },
    { key: "asylum", label: "Asylum Program Fee", value: fees.asylum, note: fees.asylum ? "Funds the asylum program" : "Nonprofits don't pay it" },
    { key: "fraud", label: "Fraud prevention fee", value: fees.fraud, note: filing === "new" ? "Due the first time an employer files for a worker" : "Not due when the same employer extends" },
    ...(fees.staff ? [{ key: "staff", label: "9-11 Biometric Fee", value: fees.staff, note: "Over half the staff on H-1B or L-1" }] : []),
  ];
}

/** An H-1B petition's fees added up for one employer and one filing, on paper, with the online total beside it. */
export function H1bFeeCalculator() {
  const staffId = useId();
  const [filing, setFiling] = useState<H1bFiling>("new");
  const [size, setSize] = useState<H1bEmployerSize>("over-25");
  const [kind, setKind] = useState<H1bEmployerKind>("company");
  const [mostlyVisaStaff, setMostlyVisaStaff] = useState(false);
  const petition = { filing, size, kind, mostlyVisaStaff };
  const fees = h1bPetitionFees(petition);
  const parts = partsOf(fees, filing, kind);
  const due = parts.filter((p) => p.value > 0).length;
  const online = h1bPetitionFees({ ...petition, online: true }).total;
  return (
    <div className="object mt-4 grid max-w-4xl grid-cols-1 gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] [&>*]:min-w-0">
      <div className="space-y-5">
        <ChoiceRow label="What it's for" options={FILINGS} value={filing} onChange={setFiling} />{" "}
        <ChoiceRow label="The employer's full-time staff in the US" options={SIZES} value={size} onChange={setSize} />{" "}
        <div>
          <ChoiceRow label="The employer is" options={KINDS} value={kind} onChange={setKind} />{" "}
          {KIND_NOTE[kind] ? <p className="mt-2 text-sm text-soft">{KIND_NOTE[kind]}</p> : null}
        </div>{" "}
        {size === "over-25" ? (
          <label htmlFor={staffId} className="flex min-h-11 items-center gap-3 text-base">
            <input id={staffId} type="checkbox" checked={mostlyVisaStaff} onChange={(e) => setMostlyVisaStaff(e.target.checked)} className="size-5 shrink-0 accent-primary" />{" "}
            <span>{keepWhole("50 or more US employees, over half of them on H-1B or L-1")}</span>
          </label>
        ) : null}
      </div>{" "}
      <div className="border-2 border-border bg-tint p-4 sm:p-5">
        <div aria-live="polite">
          <p className="text-sm font-bold">This petition costs</p>{" "}
          <p className="mt-1 font-heading text-4xl font-bold tabular-nums">{formatDollars(fees.total)}</p>{" "}
          <p className="mt-1 text-base text-soft">{online === fees.total ? "On paper or online" : `On paper. Filed online, ${formatDollars(online)}`}</p>
        </div>{" "}
        <RingChart label="The fees that make it up" say={formatDollars} zeros className="mt-5" parts={parts}>
          <RingFigure figure={String(due)} words={due === 1 ? "fee" : "fees"} />
        </RingChart>
      </div>
    </div>
  );
}
