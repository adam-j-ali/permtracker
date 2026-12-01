/**
 * The social card for one Occupation page: the kind and the job's title beside a drawn case folder, and no figure
 * (src/lib/entityOg.tsx). Cached for the page's own window; a missing entity is a 404 here too.
 */
import { ENTITY_OG_SIZE, generateEntityOG } from "@/lib/entityOg";
import { resolveEntity } from "@/lib/db/entityDetail";
import { SOCIAL_CARD_CONTENT_TYPE } from "@/lib/socialCard";

export const runtime = "nodejs";
export const revalidate = 2592000;
export const alt = "The occupation's title beside a case folder, from PERM Tracker";
export const size = ENTITY_OG_SIZE;
export const contentType = SOCIAL_CARD_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const found = await resolveEntity("occupation", slug);
  if (!found) return new Response("Not found", { status: 404 });
  return generateEntityOG("occupation", found.row.name);
}
