import { keepWhole } from "@/components/ui/keep-whole";
import { PhoneFold, type ShutOn } from "@/components/ui/phone-fold";
import { cn } from "@/lib/utils";

/** A long part of a page behind one handle on a phone, for a part that carries its own heading. A wider screen shows it
 *  as it is, and a link to anything in it opens it. `shutOn` puts the handle on a computer too, or there alone; a part
 *  folded on a computer alone opens only for a link to something inside it, never for one to the section around it. */
export function PhonePart({ title, line, className, row = false, shutOn = "phone", children }: {
  title: string;
  /** What's inside, under the closed title: the part's answer in one line. */
  line?: string;
  className?: string;
  /** It follows another closed part: the usual gap, and no second rule above it. */
  row?: boolean;
  shutOn?: ShutOn;
  children: React.ReactNode;
}) {
  return (
    <PhoneFold
      phoneOnly
      anchored={shutOn !== "wide"}
      shutOn={shutOn}
      className={cn(
        shutOn !== "wide" && "max-sm:border-y-2 max-sm:border-border",
        shutOn !== "wide" && row && "max-sm:mt-3 max-sm:border-t-0",
        shutOn !== "phone" && "sm:mt-6 sm:border-b-2 sm:border-border sm:[&>summary]:py-2",
        className,
      )}
      title={
        <span className="min-w-0 flex-1 py-2">
          <span className="block font-heading text-lg font-bold">{keepWhole(title)}</span>{" "}
          {line ? <span className="block text-base leading-snug text-soft">{keepWhole(line)}</span> : null}
        </span>
      }
    >
      {children}
    </PhoneFold>
  );
}
