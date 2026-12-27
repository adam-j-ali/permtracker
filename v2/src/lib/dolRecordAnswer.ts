import type { DolCarried } from "@/lib/dolCarried";
import type { LcaPay } from "@/lib/lcaPay";

/** DOL's public record of one number, as /api/my-road/record answers it (src/lib/db/dolRecord.ts reads it). */
export interface DolRecordAnswer {
  record: DolCarried;
  /** False while DOL hasn't listed the number: only the day the number itself carries is known. */
  fromDol: boolean;
  /** An LCA's place and pay; null until DOL's file holds it, and for any other kind of number. */
  pay: LcaPay | null;
}

/** That record, asked from the browser. Null when it couldn't be read, which is never "no record". */
export async function askDolRecord(caseNumber: string): Promise<DolRecordAnswer | null> {
  try {
    const r = await fetch(`/api/my-road/record?case=${encodeURIComponent(caseNumber)}`);
    return r.ok ? ((await r.json()) as DolRecordAnswer) : null;
  } catch {
    return null;
  }
}
