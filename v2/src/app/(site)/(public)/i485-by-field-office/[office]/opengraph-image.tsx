/**
 * The social card for one USCIS office's I-485 page: the office's name beside a drawn case folder and no figure
 * (src/lib/entityOg.tsx), so a link shared in a group says which office it is. Reads no data.
 */
import { BuildingsIcon } from "@phosphor-icons/react/ssr";

import { ENTITY_OG_SIZE, generateLabelledOG } from "@/lib/entityOg";
import { SOCIAL_CARD_CONTENT_TYPE } from "@/lib/socialCard";
import { officeBySlug, officePlace, postedPlaceBySlug } from "@/lib/uscisOffices";

export const runtime = "nodejs";
export const revalidate = 2592000;
export const alt = "The USCIS office's name beside a case folder, from PERM Tracker";
export const size = ENTITY_OG_SIZE;
export const contentType = SOCIAL_CARD_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ office: string }> }) {
  const { office: slug } = await params;
  const office = postedPlaceBySlug(slug) ?? officeBySlug(slug);
  if (!office) return new Response("Not found", { status: 404 });
  return generateLabelledOG("Green card cases (I-485) at", BuildingsIcon, officePlace(office));
}
