"use client";

import dynamic from "next/dynamic";

/** PeopleAtThisPoint, loaded only where it's shown: none of it is in a page's first draw. */
export const PeopleHere = dynamic(() => import("./PeopleAtThisPoint").then((m) => m.PeopleAtThisPoint), { ssr: false });
