import { CourtContact } from "@/components/courts/CourtContact";
import { NextTool } from "@/components/tools/NextTool";
import { courtAddress, courtHeading, courtHref, type CourtClosure } from "@/lib/eoirCourts";

/** A closed court's page: the court to deal with now, with its address and phone, and EOIR's notice. */
export function CourtMoved({ closed }: { closed: CourtClosure }) {
  const now = closed.movedTo;
  return (
    <div className="mt-4 space-y-3">
      {now ? (
        <>
          <NextTool href={courtHref(now)}>{`See the ${courtHeading(now)}`}</NextTool>{" "}
          <CourtContact address={courtAddress(now)} phone={now.phone} className="text-base" />
        </>
      ) : null}{" "}
      <p>
        <a href={closed.notice} className="link inline-flex min-h-11 items-center" target="_blank" rel="noopener noreferrer">
          The Justice Department&apos;s notice
        </a>
      </p>
    </div>
  );
}
