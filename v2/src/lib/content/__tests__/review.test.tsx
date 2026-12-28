/**
 * "Reviewed by" says a named attorney read these words. It shows with the
 * front matter's review, is absent without it, and doesn't outlive an edit.
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import ArticleHeader from "@/components/content/ArticleHeader";
import { reviewFingerprint, standingReview } from "@/lib/content/review";
import { generateArticleSchema } from "@/lib/content/seo";
import type { PostMeta } from "@/lib/content/types";

const BASE_META: PostMeta = {
  title: "A guide",
  description: "What it says.",
  date: "2027-01-01",
  author: "PERM Tracker data desk",
  tags: [],
  readingTime: "3 min read",
  published: true,
};

const fingerprint = reviewFingerprint("A guide", "What it says.", "The words.");
const facts = { reviewed: "2027-01-05", reviewedText: fingerprint, changed: "2027-01-05", fingerprint };

describe("an article's review", () => {
  it("stands for the words that were read and no others", () => {
    expect(standingReview(facts)).toBe("2027-01-05");
    expect(standingReview({ ...facts, reviewed: undefined })).toBeUndefined();
    expect(standingReview({ ...facts, changed: "2027-01-06" })).toBeUndefined();
    // An edit that leaves `updated` alone.
    const edited = reviewFingerprint("A guide", "What it says.", "Other words.");
    expect(standingReview({ ...facts, fingerprint: edited })).toBeUndefined();
  });

  it("is said under the title and in the page's structured data only while it stands", () => {
    const meta = { ...BASE_META, reviewed: "2027-01-05" };
    render(<ArticleHeader meta={meta} type="guides" />);
    expect(screen.getByText(/Reviewed by/).textContent).toBe(
      "Reviewed by Sabrina Soltau, immigration attorney, on January 5, 2027",
    );
    expect(generateArticleSchema(meta, "a-guide", "guides").mainEntityOfPage).toMatchObject({
      lastReviewed: "2027-01-05",
    });
  });

  it("is silent without one", () => {
    render(<ArticleHeader meta={BASE_META} type="guides" />);
    expect(screen.queryByText(/Reviewed by/)).toBeNull();
    expect(generateArticleSchema(BASE_META, "a-guide", "guides").mainEntityOfPage).not.toHaveProperty("reviewedBy");
  });
});
