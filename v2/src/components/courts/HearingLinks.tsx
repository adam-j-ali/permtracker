import { FoldedFigures } from "@/components/ui/phone-table";
import { ListPages } from "@/components/ui/list-pages";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { ScrollBox } from "@/components/ui/scroll-box";
import { telHref, webexText, type HearingCourt, type HearingLinksDoc } from "@/lib/eoirHearingLinks";
import { longDate } from "@convex/lib/months";
import { SECTION_TITLE } from "@/lib/pageTitle";

/** The source link stays on EOIR's own pages on justice.gov, whatever the stored address says. */
const EOIR_SOURCE = /^https:\/\/www\.justice\.gov\/eoir\//;
const EOIR_DIRECTORY = "https://www.justice.gov/eoir/find-immigration-court-and-access-internet-based-hearings";

/**
 * How to join a hearing at one immigration court by video or phone, as EOIR's hearing directory lists it: each judge's
 * Webex room and phone access code, with EOIR named as the source and the day it was read. `courts` is
 * `hearingCourtsFor(doc, code)`; the page leaves this out when it's empty.
 */
export function HearingLinks({
  doc,
  courts,
  className,
}: {
  doc: Pick<HearingLinksDoc, "read_on" | "updated" | "source" | "dial_in">;
  courts: HearingCourt[];
  className?: string;
}) {
  if (courts.length === 0) return null;
  const tel = telHref(doc.dial_in);
  const read = longDate(doc.read_on) ?? doc.read_on;
  const updated = longDate(doc.updated);
  return (
    <section id="join-a-hearing" aria-labelledby="join-a-hearing-title" className={className}>
      <h2 id="join-a-hearing-title" className={SECTION_TITLE}>
        Join a hearing by video or phone
      </h2>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed">
        EOIR lists a Webex room for each judge here, for hearings held online. To join by phone, call{" "}
        {tel ? (
          <a href={tel} className="link font-semibold whitespace-nowrap">
            {doc.dial_in}
          </a>
        ) : (
          <span className="font-semibold whitespace-nowrap">{doc.dial_in}</span>
        )}{" "}
        and enter the judge&apos;s access code.
      </p>{" "}
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-soft">
        Your hearing notice says whether it&apos;s in person or online. Without a representative of record, a hearing is
        in person by default. If you aren&apos;t sure, call the court. Recording or photographing any part of a hearing
        is prohibited.
      </p>{" "}
      {courts.map((court, i) => {
        const listId = `hearing-rooms-${i + 1}`;
        return (
          <div key={court.name} className="mt-6">
            {" "}
            {courts.length > 1 ? (
              <h3 className="font-heading text-lg font-bold">{court.name}</h3>
            ) : null}{" "}
            <ScrollBox cue label={`Webex rooms and phone access codes, ${court.name}`} className="mt-3">
              <table className="w-full sm:min-w-[40rem] border-collapse text-left text-base">
                <thead>
                  <tr className="border-b-2 border-foreground">
                    <th scope="col" className="py-2 pr-4 font-semibold">
                      Judge{" "}
                    </th>
                    <th scope="col" className="py-2 pr-4 font-semibold">
                      Video hearing room{" "}
                    </th>
                    <th scope="col" className="py-2 font-semibold max-sm:hidden">
                      Phone access code{" "}
                    </th>
                  </tr>
                </thead>
                <tbody id={listId}>
                  {court.judges.map((j) => (
                    <tr key={`${j.name}-${j.link ?? j.access_code ?? ""}`} className="border-b border-border align-top">
                      <td className="py-2 pr-4">
                        <span className="font-semibold">{j.name}</span>{" "}
                        {j.note ? <span className="block text-sm text-soft">{j.note}</span> : null}{" "}
                        <FoldedFigures wrap items={[{ key: "code", label: "Phone access code", value: j.access_code ?? "Not listed" }]} />
                      </td>
                      <td className="py-2 pr-4">
                        {j.link ? (
                          <NewTabLink href={j.link} className="min-h-11 break-all">
                            <span className="sr-only">{`Webex room of ${j.name}: `}</span>
                            {webexText(j.link)}
                          </NewTabLink>
                        ) : (
                          <span className="text-soft">Not listed</span>
                        )}{" "}
                      </td>
                      <td className="py-2 font-mono tabular-nums whitespace-nowrap max-sm:hidden">
                        {j.access_code ?? <span className="font-sans text-soft">Not listed</span>}{" "}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollBox>{" "}
            <ListPages
              listId={listId}
              total={court.judges.length}
              perPage={25}
              phonePerPage={10}
              paramKey={`hearing-${i + 1}`}
              noun="judges"
            />
          </div>
        );
      })}{" "}
      <p className="mt-4 max-w-3xl text-sm leading-relaxed text-soft">
        Source: Justice Department,{" "}
        <NewTabLink href={EOIR_SOURCE.test(doc.source) ? doc.source : EOIR_DIRECTORY} inline>
          EOIR&apos;s hearing directory
        </NewTabLink>
        {updated ? `, updated ${updated}.` : "."}
        {` Read ${read}.`}
      </p>
    </section>
  );
}
