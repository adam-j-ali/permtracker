import { PhoneFold } from "@/components/ui/phone-fold";
import { cn } from "@/lib/utils";

/** A long part of a page behind one handle on a phone, for a part that carries its own heading. A wider screen shows it
 *  as it is, and a link to anything in it opens it. */
export function PhonePart({ title, className, children }: { title: string; className?: string; children: React.ReactNode }) {
  return (
    <PhoneFold
      phoneOnly
      anchored
      className={cn("max-sm:border-y-2 max-sm:border-border", className)}
      title={<span className="py-2 font-heading text-lg font-bold">{title}</span>}
    >
      {children}
    </PhoneFold>
  );
}
