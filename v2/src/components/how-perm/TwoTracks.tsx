import { ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { BoldPicture } from "@/components/ui/bold-picture";
import { KeepWhole } from "@/components/ui/keep-whole";
import type { BoldPictureName } from "@/lib/boldPictures";

type Stop = { picture: BoldPictureName; words: string };

const TRACKS: { name: string; stops: Stop[] }[] = [
  {
    name: "In the US",
    stops: [
      { picture: "folder", words: "File the I-485" },
      { picture: "interview", words: "Fingerprints, maybe an interview" },
      { picture: "card", words: "Green card" },
    ],
  },
  {
    name: "Abroad",
    stops: [
      { picture: "passport", words: "Send NVC your papers" },
      { picture: "interview", words: "Interview at the consulate" },
      { picture: "plane", words: "Fly in with the visa, then the card" },
    ],
  },
];

/** The last step goes one of two ways, each a row of three stops ending at the card. */
export function TwoTracks() {
  return (
    <div className="space-y-6">
      {TRACKS.map((t) => (
        <div key={t.name}>
          <h3 className="font-heading text-lg font-bold">{t.name}</h3>{" "}
          <ol className="mt-3 flex items-start gap-1 sm:gap-3">
            {t.stops.map((s, i) => (
              <li key={s.words} className="flex min-w-0 flex-1 items-start gap-1 sm:gap-3">
                <span className="min-w-0 flex-1">
                  <BoldPicture name={s.picture} framed flat />{" "}
                  <span className="mt-2 block text-sm font-bold leading-snug [overflow-wrap:anywhere]">
                    <KeepWhole>{s.words}</KeepWhole>
                  </span>
                </span>
                {i < t.stops.length - 1 ? <ArrowRightIcon weight="bold" aria-hidden="true" className="mt-8 size-4 shrink-0 sm:size-6" /> : null}{" "}
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}
