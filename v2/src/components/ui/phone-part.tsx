import { PhoneFold } from "@/components/ui/phone-fold";
import { cn } from "@/lib/utils";

/** A long part of a page behind one handle on a phone, for a part that carries its own heading. A wider screen shows it
 *  as it is, and a link to anything in it opens it. */
export function PhonePart({ title, line, className, row = false, children }: {
  title: string;
  /** What's inside, under the closed title: the part's answer in one line. */
  line?: string;
  className?: string;
  /** It follows another closed part: the usual gap, and no second rule above it. */
  row?: boolean;
  children: React.ReactNode;
}) {
  return (
    <PhoneFold
      phoneOnly
      anchored
      className={cn("max-sm:border-y-2 max-sm:border-border", row && "max-sm:mt-3 max-sm:border-t-0", className)}
      title={
        <span className="min-w-0 flex-1 py-2">
          <span className="block font-heading text-lg font-bold">{title}</span>{" "}
          {line ? <span className="block text-base leading-snug text-soft">{line}</span> : null}
        </span>
      }
    >
      {children}
    </PhoneFold>
  );
}
