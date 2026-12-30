"use client";

import { IntentLink } from "@/components/ui/intent-link";

import { postOfCaseNumber } from "@/lib/consular/postCodes";
import { useConsularPosts } from "@/lib/consular/useConsularPosts";

/** Which consulate a State case number's first three letters name, linked to its page here when there is one. */
export function CaseNumberPost({ number, className }: { number: string; className?: string }) {
  const post = postOfCaseNumber(number);
  const { posts } = useConsularPosts();
  if (!post) return null;
  const listed = posts?.some((p) => p.slug === post.slug) ?? false;
  return (
    <p className={className}>
      {`Its first three letters, ${post.code}, are the State Department's code for `}
      {listed ? (
        <IntentLink href={`/consular-posts/${post.slug}`} className="link font-bold">
          {post.name}
        </IntentLink>
      ) : (
        <b className="font-bold">{post.name}</b>
      )}
      . A case can still be moved to another consulate.
    </p>
  );
}
