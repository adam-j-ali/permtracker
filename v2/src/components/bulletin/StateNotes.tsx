import { BULLETIN_NOTES } from "@/lib/bulletinNotes";
import { bulletinMonthLabel } from "@/lib/bulletinNext";
import { cn } from "@/lib/utils";
import { CARD_TITLE } from "@/lib/pageTitle";

/** State's own notes on a month's bulletin, with the link to read them. Nothing for a month with none. */
export function StateNotes({ month, className }: { month: string; className?: string }) {
  const notes = BULLETIN_NOTES[month];
  if (!notes) return null;
  const label = bulletinMonthLabel(month);
  return (
    <section aria-labelledby="state-says" className={cn("max-w-3xl", className)}>
      <h2 id="state-says" className={CARD_TITLE}>
        {`What State says in the ${label} bulletin`}
      </h2>{" "}
      <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-relaxed">
        {notes.lines.map((line) => (
          <li key={line}>{line} </li>
        ))}
      </ul>{" "}
      <p className="mt-1">
        <a href={notes.sourceUrl} target="_blank" rel="noopener noreferrer" className="link inline-flex min-h-11 items-center">
          {`Read State's ${label} bulletin`}
        </a>
      </p>
    </section>
  );
}
