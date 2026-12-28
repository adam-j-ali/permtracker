"use client";

import { BulletinAlertForm } from "@/components/tools/BulletinAlertForm";
import { usePlaceInLine } from "@/components/tools/placeInLine/PlaceInLineContext";

/** The bulletin's email alert on the line and date asked at the top of the place-in-line page. */
export function PlaceInLineAlert({ source }: { source: string }) {
  return <BulletinAlertForm source={source} line={usePlaceInLine() ?? undefined} />;
}
