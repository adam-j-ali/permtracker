"use client";

import type { ReactNode } from "react";

import { BulletinGrid } from "@/components/board/BoardParts";
import { ChoiceBox } from "@/components/ui/time-frame";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { bulletinMoves } from "@/lib/board";
import { unpackBulletins, type PackedBulletins } from "@/lib/bulletinPair";
import { monthYear } from "@convex/lib/months";

/**
 * The newest visa bulletin against the one before (`children`), or any two the reader picks (`?bulletin=` and
 * `?against=`), the older one always on the "compared with" side.
 */
export function BulletinPair({ packed, children }: { packed: PackedBulletins; children: ReactNode }) {
  const params = useUrlSearchParams();
  const held = packed.months.map(([month]) => month);
  const asked = (name: string) => held.find((m) => m === params.get(name));
  const newest = held[held.length - 1]!;
  // The oldest bulletin has none before it, so it's offered only as the one to compare with.
  const wanted = asked("bulletin");
  const bulletin = wanted && wanted !== held[0] ? wanted : newest;
  const before = held[held.indexOf(bulletin) - 1];
  const other = asked("against");
  const against = other && other !== bulletin ? other : before;
  const picked = against !== undefined && (bulletin !== newest || against !== before);
  const [older, later] = picked && against > bulletin ? [bulletin, against] : [against, bulletin];
  const words = (m: string) => monthYear(m) ?? m;
  const options = (months: readonly string[]) =>
    [...months].reverse().map((m) => (
      <option key={m} value={m}>{`${words(m)} `}</option>
    ));
  const months = picked ? unpackBulletins(packed, [older!, later]) : [];
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <ChoiceBox label="Bulletin" value={bulletin} onChange={(m) => patchAddress({ bulletin: m === newest ? null : m, against: null })}>
          {options(held.slice(1))}
        </ChoiceBox>{" "}
        <ChoiceBox label="Compared with" value={against ?? ""} onChange={(m) => patchAddress({ against: m === before ? null : m })}>
          {options(held.filter((m) => m !== bulletin))}
        </ChoiceBox>
      </div>{" "}
      {picked && months.length === 2 ? (
        <>
          <p className="mb-3 text-base" aria-live="polite">{`${words(later)}, compared with ${words(older!)}.`}</p>{" "}
          <BulletinGrid rows={bulletinMoves(months[1]!, months[0]!, packed.categories, packed.countries, true)} monthLabel={words(later)} />
        </>
      ) : (
        children
      )}
    </>
  );
}
