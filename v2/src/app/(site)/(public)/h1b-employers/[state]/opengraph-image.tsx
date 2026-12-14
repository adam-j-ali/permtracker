/**
 * The social card for one state's H-1B employers: "H-1B employers in" and the state's name beside a drawn case folder,
 * and no figure (a card a platform caches never carries one; src/lib/entityOg.tsx), so a shared state ranking says
 * which state it is. Reads no data: the state comes from the address.
 */
import { BuildingsIcon } from "@phosphor-icons/react/ssr";

import { ENTITY_OG_SIZE, generateLabelledOG } from "@/lib/entityOg";
import { placeName, stateFromSlug } from "@/lib/h1bRanks";
import { SOCIAL_CARD_CONTENT_TYPE } from "@/lib/socialCard";

export const runtime = "nodejs";
export const revalidate = 2592000;
export const alt = "The state's name beside a case folder, from PERM Tracker";
export const size = ENTITY_OG_SIZE;
export const contentType = SOCIAL_CARD_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ state: string }> }) {
  const code = stateFromSlug((await params).state);
  if (!code) return new Response("Not found", { status: 404 });
  return generateLabelledOG("H-1B employers in", BuildingsIcon, placeName(code));
}
