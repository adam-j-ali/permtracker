/**
 * A government fee printed inside an article, read from the fee data the calculator adds up
 * (convex/lib/perm/calculators/greenCardFees.ts), so no fee is typed into prose.
 */
import { longDate } from "@convex/lib/months";
import { KeepWhole } from "@/components/ui/keep-whole";
import { calculateGreenCardFees, FEE_SCHEDULE, STATE_FEES } from "@/lib/perm";

const FEES = {
  i140Paper: FEE_SCHEDULE.i140Paper,
  i140Online: FEE_SCHEDULE.i140Online,
  asylumRegular: FEE_SCHEDULE.asylumProgramFee.regular,
  asylumSmall: FEE_SCHEDULE.asylumProgramFee.small,
  asylumNonprofit: FEE_SCHEDULE.asylumProgramFee.nonprofit,
  premium: FEE_SCHEDULE.i907I140,
  i485Adult: FEE_SCHEDULE.i485Adult,
  i485AdultOnline: FEE_SCHEDULE.i485AdultOnline,
  i485Child: FEE_SCHEDULE.i485ChildWithParent,
  i485ChildOnline: FEE_SCHEDULE.i485ChildWithParentOnline,
  workPermit: FEE_SCHEDULE.i765WithPendingI485,
  travel: FEE_SCHEDULE.i131WithPendingI485,
  travelOnline: FEE_SCHEDULE.i131WithPendingI485Online,
  visa: STATE_FEES.ivEmployment,
  immigrantFee: FEE_SCHEDULE.immigrantFee,
  /** One adult for a regular employer, on paper: the I-140, its asylum program fee and the I-485, nothing optional. */
  oneAdult: calculateGreenCardFees({ petitioner: "regular", adults: 1 }).total,
} as const;

export function Fee({ of }: { of: keyof typeof FEES }) {
  return <>{FEES[of].toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 })}</>;
}

/** The day each source was last read, said the same way wherever the fees are printed. */
export function FeeAsOf() {
  return (
    <>
      USCIS&apos;s <a href={FEE_SCHEDULE.source} target="_blank" rel="noopener noreferrer">fee schedule (Form <KeepWhole>G-1055</KeepWhole>)</a>, edition {FEE_SCHEDULE.edition}, read {longDate(FEE_SCHEDULE.readIso)} (premium
      processing {longDate(FEE_SCHEDULE.i907ReadIso)}), and State&apos;s, read {longDate(STATE_FEES.readIso)}
    </>
  );
}
