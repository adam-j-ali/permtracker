/**
 * cspa_age over /v1: a child's date of birth must never be in an address, which servers, proxies and error reports
 * keep. The dates come in a POST's body; a GET is refused without a word of what it carried.
 */
import "server-only";

import { CSPA_FIELDS } from "./dateCalculations";
import { readDateCalculation } from "./dateReads";
import type { ReadResult } from "./reads";
import { apiPost } from "./route";
import { sandboxCspaAge } from "./sandbox";

export const CSPA_BY_ADDRESS: ReadResult<never> = {
  ok: false,
  status: 400,
  code: "bad_request",
  message: "Send cspa_age as a POST to /v1/dates/cspa_age, with its dates in a JSON body. A date of birth never goes in the address.",
};

export const postCspaAge = apiPost(
  "/dates/cspa_age",
  [],
  `Send JSON whose fields are among ${CSPA_FIELDS.join(", ")}, each a string.`,
  async (caller, body) => {
    const ask = (name: string) => (typeof body[name] === "string" ? body[name] : "");
    return caller.sandbox ? sandboxCspaAge(ask) : readDateCalculation("cspa_age", ask);
  },
  CSPA_FIELDS,
);
