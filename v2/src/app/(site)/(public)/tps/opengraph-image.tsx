/**
 * The social card for /tps: what the page is beside a drawn case folder, and no figure (a card a platform caches
 * never carries one; src/lib/entityOg.tsx). Reads no data.
 */
import { GlobeHemisphereWestIcon } from "@phosphor-icons/react/ssr";

import { ENTITY_OG_SIZE, generateLabelledOG } from "@/lib/entityOg";
import { SOCIAL_CARD_CONTENT_TYPE } from "@/lib/socialCard";

export const runtime = "nodejs";
export const revalidate = 2592000;
export const alt = "Temporary Protected Status: every country and its dates, beside a case folder, from PERM Tracker";
export const size = ENTITY_OG_SIZE;
export const contentType = SOCIAL_CARD_CONTENT_TYPE;

export default async function Image() {
  return generateLabelledOG("Temporary Protected Status", GlobeHemisphereWestIcon, "Every country and its dates");
}
