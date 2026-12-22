import { Fragment } from "react";

import { ADJOURNMENT_CODES, type ClockEffect } from "@convex/lib/asylumCourt";

/** EOIR's adjournment codes with one effect on the work permit clock, from the list the count reads. */
export function AdjournmentCodeTable({ effect, caption }: { effect: ClockEffect; caption: string }) {
  return (
    <div className="max-w-3xl">
      <table className="w-full text-left text-base">
        <caption className="sr-only">{caption}{" "}</caption>
        <thead>
          <tr className="border-b-2 border-border">
            <th scope="col" className="w-20 py-2 pr-4 font-bold">Code{" "}</th>
            <th scope="col" className="py-2 font-bold">What the court calls it{" "}</th>
          </tr>
        </thead>
        <tbody>
          {ADJOURNMENT_CODES.filter((c) => c.effect === effect).map((c) => (
            <tr key={c.value} className="border-b border-border align-top">
              <th scope="row" className="py-2 pr-4 font-bold tabular-nums">{c.code}{" "}</th>
              <td className="py-2">
                {c.name.split("/").map((part, i) => (
                  <Fragment key={i}>
                    {i > 0 ? (
                      <>
                        /<wbr />
                      </>
                    ) : null}
                    {part}
                  </Fragment>
                ))}{" "}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
