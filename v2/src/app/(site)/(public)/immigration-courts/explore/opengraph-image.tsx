/**
 * The social card for /immigration-courts/explore: what the page is beside a drawn case folder, and no figure (a card a
 * platform caches never carries one; src/lib/entityOg.tsx). Reads no data.
 */
import { GavelIcon } from "@phosphor-icons/react/ssr";

import { ENTITY_OG_SIZE, generateLabelledOG } from "@/lib/entityOg";
import { SOCIAL_CARD_CONTENT_TYPE } from "@/lib/socialCard";

export const runtime = "nodejs";
export const revalidate = 2592000;
export const alt = "Immigration court decisions by court, judge and year, beside a case folder, from PERM Tracker";
export const size = ENTITY_OG_SIZE;
export const contentType = SOCIAL_CARD_CONTENT_TYPE;

export default async function Image() {
  return generateLabelledOG("Immigration court decisions", GavelIcon, "By court, judge, year and more");
}
