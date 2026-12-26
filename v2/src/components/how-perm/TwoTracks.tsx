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
          {/* The arrow stands in the gap, so all three pictures are one size and a word keeps the whole width under its own. */}
          <ol className="mt-3 grid max-w-2xl grid-cols-3 gap-2 min-[375px]:gap-5 sm:gap-10">
            {t.stops.map((s, i) => (
              <li key={s.words} className="relative min-w-0">
                <BoldPicture name={s.picture} framed flat />{" "}
                {i > 0 ? (
                  <ArrowRightIcon
                    weight="bold"
                    aria-hidden="true"
                    className="absolute -left-[1.125rem] top-8 hidden size-4 min-[375px]:block sm:-left-8 sm:top-12 sm:size-6"
                  />
                ) : null}{" "}
                <span className="mt-2 block text-sm font-bold leading-snug">
                  <KeepWhole>{s.words}</KeepWhole>
                </span>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}
