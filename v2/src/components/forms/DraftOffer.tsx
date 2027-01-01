import { Button } from "@/components/ui/button";

/** The case an earlier visit left half entered, to take back or let go. */
export function DraftOffer({ at, onTake, onDiscard }: { at: number; onTake: () => void; onDiscard: () => void }) {
  const when = new Date(at).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "long", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
  return (
    <section aria-label="Your unsaved changes" className="border-2 border-border bg-tint p-4">
      <p className="text-base font-bold">You left this case half entered on {when}.</p>{" "}
      <div className="mt-3 flex flex-wrap gap-3">
        <Button type="button" onClick={onTake}>Pick up where you left off</Button>{" "}
        <Button type="button" variant="outline" onClick={onDiscard}>Discard the draft</Button>
      </div>
    </section>
  );
}
