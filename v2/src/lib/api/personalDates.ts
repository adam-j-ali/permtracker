/**
 * The date calculations whose answers describe one person (a child's date of birth, an asylum case, a stay without
 * status, a job about to end). Over /v1 each is a POST, so what it takes is never in an address, which servers,
 * proxies and error reports keep. A GET is refused without a word of what it carried.
 */
import "server-only";

import { DATE_CALCULATIONS } from "./dateCalculations";
import { readDateCalculation } from "./dateReads";
import type { ReadResult } from "./reads";
import { apiGet, apiPost } from "./route";
import { sandboxDates } from "./sandbox";

export const BY_POST = ["cspa_age", "asylum_clock", "unlawful_presence", "job_change"] as const;
export type PersonalCalculation = (typeof BY_POST)[number];

export const isByPost = (calculation: string): calculation is PersonalCalculation => (BY_POST as readonly string[]).includes(calculation);

export const byAddressRefusal = (calculation: PersonalCalculation): ReadResult<never> => ({
  ok: false,
  status: 400,
  code: "bad_request",
  message: `Send ${calculation} as a POST to /v1/dates/${calculation}, with what it takes in a JSON body. It describes one person, so it never goes in the address.`,
});

/** The two handlers of /v1/dates/<calculation>'s own route: the POST that answers and the GET that only says so. */
export function personalDateRoute(calculation: PersonalCalculation) {
  const takes = DATE_CALCULATIONS[calculation].takes;
  const refuse = async () => byAddressRefusal(calculation);
  return {
    GET: apiGet(refuse, { sandbox: refuse }),
    POST: apiPost(
      `/dates/${calculation}`,
      [],
      `Send JSON whose fields are among ${takes.join(", ")}, each a string.`,
      async (caller, body) => {
        const ask = (name: string) => (typeof body[name] === "string" ? body[name] : "");
        return caller.sandbox ? sandboxDates(calculation, ask) : readDateCalculation(calculation, ask);
      },
      takes,
    ),
  };
}
