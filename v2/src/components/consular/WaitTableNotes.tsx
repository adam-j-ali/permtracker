import { FinePrint } from "@/components/data/FinePrint";

export const STATE_WAIT_PAGE = "https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/global-visa-wait-times.html";
const IV_TOOL = "https://travel.state.gov/content/travel/en/us-visas/immigrate/nvc-timeframes.html";

/** What State's wait table is and isn't, under every page that prints it. */
export function WaitTableNotes() {
  return (
    <FinePrint summary="What State's table is, and isn't" className="mt-10">
      <ul className="max-w-2xl list-disc space-y-2 pl-5 text-base leading-relaxed">
        <li>
          It&apos;s the wait for a <strong>nonimmigrant</strong> visa interview. The immigrant visa (green card) interview is
          scheduled by the National Visa Center:{" "}
          <a href={IV_TOOL} target="_blank" rel="noopener noreferrer" className="link">
            its own timeframes
          </a>
          .
        </li>{" "}
        <li>Visitors&apos; average wait runs from paying the fee to the interview, over the month before, and State prints it only where the next appointment is more than three months out.</li>{" "}
        <li>Applicants who qualify for an interview waiver aren&apos;t in it.</li>{" "}
        <li>State doesn&apos;t say what &ldquo;NA&rdquo; means. It&apos;s shown here as &ldquo;No figure&rdquo;.</li>{" "}
        <li>
          State updates it about once a month.{" "}
          <a href={STATE_WAIT_PAGE} target="_blank" rel="noopener noreferrer" className="link">
            State&apos;s own page
          </a>{" "}
          is the authority on any one consulate.
        </li>
      </ul>
    </FinePrint>
  );
}
