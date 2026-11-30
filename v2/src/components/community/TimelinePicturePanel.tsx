"use client";

import { useMemo } from "react";

import { TimelinePictures } from "@/components/tools/TimelinePictures";
import { validateTimeline, type TimelineInput } from "@/lib/communityTimeline";
import { easternDay } from "@/lib/time";
import { picturesFromTimeline } from "@/lib/timelinePicture";

/**
 * A saved green card timeline as pictures, one per form, from the dates in the form as it stands. Loaded only when
 * its author asks for it (ShareTimeline's "Make a picture"), so the pages carrying the form don't carry the picture code.
 */
export function TimelinePicturePanel({ form }: { form: TimelineInput }) {
  const result = useMemo(() => {
    // Checked exactly as Save checks it; "today" for a case still waiting is the Eastern day.
    const checked = validateTimeline(form);
    return checked.ok ? { cards: picturesFromTimeline(checked.value, easternDay()), message: null } : { cards: [], message: checked.message };
  }, [form]);
  if (result.message) return <p className="text-base">{result.message} </p>;
  if (result.cards.length === 0) return <p className="text-base">Add a date to your timeline, and its picture shows here. </p>;
  return (
    <div>
      <p className="max-w-prose text-base leading-relaxed text-soft">
        One for each form, from your dates. It shows no case number and no name.
      </p>{" "}
      <TimelinePictures cards={result.cards} event="timeline_picture_shared" className="mt-4" />
    </div>
  );
}
