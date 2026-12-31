/**
 * The social card for one immigration court: its place beside a drawn case folder and no figure (src/lib/entityOg.tsx),
 * so a shared link says which court it is.
 */
import { GavelIcon } from "@phosphor-icons/react/ssr";

import { ENTITY_OG_SIZE, generateLabelledOG } from "@/lib/entityOg";
import { SOCIAL_CARD_CONTENT_TYPE } from "@/lib/socialCard";
import { getEoirCourts } from "@/lib/db/eoirCourts";
import { shownCourts } from "@/lib/eoirCourts";

export const runtime = "nodejs";
export const revalidate = 2592000;
export const alt = "The court's name beside a case folder, from PERM Tracker";
export const size = ENTITY_OG_SIZE;
export const contentType = SOCIAL_CARD_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ court: string }> }) {
  const { court: slug } = await params;
  const doc = await getEoirCourts();
  const court = doc ? shownCourts(doc).find((c) => c.slug === slug) : undefined;
  if (!court) return new Response("Not found", { status: 404 });
  return generateLabelledOG("The immigration court in", GavelIcon, court.place);
}
