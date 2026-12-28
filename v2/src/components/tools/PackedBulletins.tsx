"use client";

/** The two answers that read the whole bulletin archive, handed it packed (src/lib/packBulletins.ts). */

import { useMemo, type ComponentProps } from "react";

import { PriorityDateEstimator } from "@/components/tools/PriorityDateEstimator";
import { PlaceInLineAnswer } from "@/components/tools/placeInLine/PlaceInLineAnswer";
import { unpackBulletins, type PackedBulletins } from "@/lib/packBulletins";

export function PackedPlaceInLineAnswer({ packed, ...rest }: { packed: PackedBulletins } & Omit<ComponentProps<typeof PlaceInLineAnswer>, "bulletins">) {
  const bulletins = useMemo(() => unpackBulletins(packed), [packed]);
  return <PlaceInLineAnswer bulletins={bulletins} {...rest} />;
}

export function PackedPriorityDateEstimator({ packed, ...rest }: { packed: PackedBulletins } & Omit<ComponentProps<typeof PriorityDateEstimator>, "bulletins">) {
  const bulletins = useMemo(() => unpackBulletins(packed), [packed]);
  return <PriorityDateEstimator bulletins={bulletins} {...rest} />;
}
