import { PictureStops, type PictureStop } from "@/components/ui/picture-stops";

const TRACKS: { name: string; stops: PictureStop[] }[] = [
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
          <PictureStops stops={t.stops} label={t.name} className="mt-3" />
        </div>
      ))}
    </div>
  );
}
