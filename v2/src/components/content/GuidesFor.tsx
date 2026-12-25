import Link from "next/link";

import { KeepWhole } from "@/components/ui/keep-whole";
import { getPostBySlug } from "@/lib/content";
import data from "../../../scripts/data/guide_pages.json";

/**
 * The guides that explain a page, at its foot, each by its own title (scripts/data/guide_pages.json names the pairs
 * and scripts/audit_articles.py holds both directions). `skip` names a guide the page already links higher up.
 */
export function GuidesFor({ page, skip = [] }: { page: string; skip?: readonly string[] }) {
  const guides = Object.entries(data.pages as Record<string, string>)
    .filter(([slug, explains]) => explains === page && !skip.includes(slug))
    .flatMap(([slug]) => {
      const title = getPostBySlug("guides", slug)?.meta.title;
      return title ? [{ slug, title }] : [];
    });
  if (guides.length === 0) return null;
  return (
    <nav aria-label="Guides to this page" className="mt-8">
      <ul>
        {guides.map((g) => (
          <li key={g.slug}>
            <Link href={`/guides/${g.slug}`} className="link inline-flex min-h-11 items-center text-base font-semibold">
              <KeepWhole>{g.title}</KeepWhole>
            </Link>{" "}
          </li>
        ))}
      </ul>
    </nav>
  );
}
