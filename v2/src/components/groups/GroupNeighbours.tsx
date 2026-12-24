import { Neighbours } from "@/components/content/Neighbours";
import { GROUP_PATH, groupSiblings, type GroupKind } from "@/lib/db/groups";
import { industryLabel } from "@/lib/naicsTitles";
import { scrubWithheldText } from "@/lib/privacy/withheld";
import { softFail } from "@/lib/softRead";

const LABEL: Record<GroupKind, string> = {
  city: "The busier and quieter cities next to this one in its state",
  industry: "The industries before and after this one, busiest first",
  country: "The countries before and after this one, busiest first",
};

/**
 * The pages either side of a city, industry or country in the list its index shows. It reads on its own, inside a
 * Suspense boundary, and a failed read leaves the links out.
 */
export async function GroupNeighbours({ kind, slug, groupKey, className }: { kind: GroupKind; slug: string; groupKey: string; className?: string }) {
  const siblings = await groupSiblings(kind, groupKey).catch(softFail("GroupNeighbours.groupSiblings", []));
  const list = siblings
    .map((g) => ({ href: `${GROUP_PATH[kind]}/${g.slug}`, name: kind === "industry" ? industryLabel(g.key) : g.label }))
    // A name that would print changed is left out whole, its address with it.
    .filter((g) => scrubWithheldText(g.name) === g.name);
  return <Neighbours label={LABEL[kind]} list={list} href={`${GROUP_PATH[kind]}/${slug}`} keepOrder className={className} />;
}
