/**
 * The social card for one US consulate: its name beside a drawn case folder and no figure (src/lib/entityOg.tsx), so a
 * shared link says which consulate it is.
 */
import { GlobeHemisphereEastIcon } from "@phosphor-icons/react/ssr";

import { ENTITY_OG_SIZE, generateLabelledOG } from "@/lib/entityOg";
import { SOCIAL_CARD_CONTENT_TYPE } from "@/lib/socialCard";
import { getConsularIndex, getWorkPosts } from "@/lib/db/consularPosts";

export const runtime = "nodejs";
export const revalidate = 2592000;
export const alt = "The consulate's name beside a case folder, from PERM Tracker";
export const size = ENTITY_OG_SIZE;
export const contentType = SOCIAL_CARD_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ post: string }> }) {
  const { post: slug } = await params;
  const [index, work] = await Promise.all([getConsularIndex(), getWorkPosts()]);
  const post = index.posts.find((p) => p.slug === slug) ?? work.find((p) => p.slug === slug);
  if (!post) return new Response("Not found", { status: 404 });
  return generateLabelledOG("Visa interviews at the US consulate in", GlobeHemisphereEastIcon, post.name);
}
