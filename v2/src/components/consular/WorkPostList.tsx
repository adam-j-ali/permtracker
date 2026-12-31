import { IntentLink } from "@/components/ui/intent-link";

import type { WorkPost } from "@/lib/db/consularPosts";
import { WORK_POST_COUNTRY } from "@/lib/consular/waitPosts";
import { SECTION_TITLE } from "@/lib/pageTitle";

/** The consulates with work, student and visitor visas alone, under their country, each linked to its page. */
export function WorkPostList({ posts, className }: { posts: readonly WorkPost[]; className?: string }) {
  if (!posts.length) return null;
  const byCountry = new Map<string, WorkPost[]>();
  for (const p of posts) {
    const country = WORK_POST_COUNTRY[p.slug] ?? "Other";
    byCountry.set(country, [...(byCountry.get(country) ?? []), p]);
  }
  const groups = [...byCountry].sort(([a, x], [b, y]) => y.length - x.length || a.localeCompare(b));
  return (
    <section className={className} aria-labelledby="work-posts">
      <h2 id="work-posts" className={SECTION_TITLE}>
        Consulates for work, student and visitor visas
      </h2>{" "}
      <p className="mt-2 max-w-3xl text-base text-muted-foreground">
        These issue no immigrant visas, so State&apos;s table above leaves them out. Each page has the next interview, how
        long a 221(g) takes there and the visas it issued.
      </p>{" "}
      <dl className="mt-5 grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
        {groups.map(([country, list]) => (
          <div key={country}>
            {" "}
            <dt className="text-base font-semibold">{country}</dt>{" "}
            <dd className="flex flex-wrap gap-x-4">
              {list.map((p) => (
                <span key={p.slug}>
                  <IntentLink href={`/consular-posts/${p.slug}`} className="link inline-flex min-h-11 items-center text-base">
                    {p.name}
                  </IntentLink>{" "}
                </span>
              ))}
            </dd>{" "}
          </div>
        ))}
      </dl>
    </section>
  );
}
