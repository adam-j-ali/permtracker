"use client";

import { RoadStations, type LaneState } from "@/components/greenCard/JourneyMap";

/** The road past PERM, each station a jump to its part of the page: the I-140 is the next one once PERM is certified. */
const STATIONS: readonly { key: string; name: string; state: LaneState; to: string }[] = [
  { key: "perm", name: "PERM", state: "done", to: "/perm-queue" },
  { key: "i140", name: "I-140", state: "now", to: "#i140" },
  { key: "visa", name: "Visa bulletin", state: "ahead", to: "#visa-bulletin" },
  { key: "i485", name: "I-485", state: "ahead", to: "#i485" },
  { key: "consular", name: "Or a consulate", state: "ahead", to: "#consulate" },
  { key: "card", name: "Green card", state: "ahead", to: "#green-card" },
];

export function AfterPermRoad() {
  return (
    <RoadStations
      steps={STATIONS}
      label="The road after PERM, step by step"
      flag={false}
      hrefFor={(key) => STATIONS.find((s) => s.key === key)!.to}
    />
  );
}
