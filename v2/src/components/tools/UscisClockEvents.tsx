/**
 * What each event does to the work permit clock while USCIS has the asylum case, row for row from the table at the end
 * of USCIS's 180-Day Asylum EAD Clock Notice (revised 8/2026, read December 22 2026), in plain words.
 */
const EVENTS: readonly (readonly [event: string, clock: string])[] = [
  ["You miss a fingerprint appointment", "Stops. Starts again when you go, if USCIS agrees to a new date."],
  ["You ask for more time to send documents, and the interview moves", "Stops. Starts again when you come to the new interview."],
  ["You ask to move the case to another asylum office, a change of address included, and the interview moves", "Stops. Starts again when you come to the interview at the new office."],
  ["You send a lot of evidence just before the interview, and it has to move", "Stops. Starts again when you come to the new interview."],
  ["You ask for a later interview", "Stops. Starts again when you come to the new interview, if USCIS agrees to one."],
  ["You come to the interview without a competent interpreter", "Stops. Starts again at the next interview, if you come."],
  ["You miss the interview", "Stops that day, and can cost you the work permit unless you write to the asylum office within 10 days and show exceptional circumstances. If you do, it starts again when you come to the new interview."],
  ["You don't pick up the decision when you have to", "Stops, until your first hearing with an immigration judge at the soonest."],
  ["You miss the interview because of USCIS's mistake", "No effect: a running clock keeps running."],
  ["USCIS cancels the interview through its own fault", "No effect: a running clock keeps running."],
  ["USCIS asks for more evidence at or after the interview", "No effect: a running clock keeps running."],
  ["USCIS sends the case to immigration court", "No effect: a running clock keeps running."],
  ["USCIS reopens the case", "Starts again the day it's reopened."],
];

export function UscisClockEvents() {
  return (
    <div className="max-w-3xl">
      <table className="w-full text-left text-base">
        <caption className="sr-only">What each event does to the work permit clock while USCIS has the case{" "}</caption>
        <thead>
          <tr className="border-b-2 border-border">
            <th scope="col" className="w-1/2 py-2 pr-4 font-bold">What happens{" "}</th>
            <th scope="col" className="py-2 font-bold">The clock{" "}</th>
          </tr>
        </thead>
        <tbody>
          {EVENTS.map(([event, clock]) => (
            <tr key={event} className="border-b border-border align-top">
              <th scope="row" className="py-2 pr-4 font-normal">{event}{" "}</th>
              <td className="py-2">{clock}{" "}</td>
            </tr>
          ))}
        </tbody>
      </table>{" "}
      <p className="mt-4 text-sm leading-relaxed text-soft">
        The first eight count for a family member on your application too, where they caused the delay. From{" "}
        <a
          href="https://www.uscis.gov/sites/default/files/document/notices/Applicant-Caused-Delays-in-Adjudications-of-Asylum-Applications-and-Impact-on-Employment-Authorization.pdf"
          target="_blank"
          rel="noopener noreferrer"
          className="link"
        >
          USCIS&apos;s asylum clock notice
        </a>
        , revised 8/2026, read on Dec 22, 2026.
      </p>
    </div>
  );
}
