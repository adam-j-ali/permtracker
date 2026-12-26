import type { Metadata } from "next";
import { AuthSplit } from "@/components/auth/AuthSplit";
import { dolFigures, dolFiguresTitle } from "@/components/auth/dolFigures";
import { SigninPicture } from "@/components/auth/SigninPicture";
import { getDolPosition } from "@/lib/db/dolPosition";
import { openGraphBase } from "@/lib/openGraphBase";
import { LoginPageClient } from "./LoginPageClient";

// Static for the reason sign-up is (signup/page.tsx), read again each day and when DOL's figures change.
export const dynamic = "force-static";
export const revalidate = 86400;

export const metadata: Metadata = {
  title: "Sign In",
  description:
    "Sign in to PERM Tracker to track your own case, or every case you manage.",
  alternates: {
    canonical: "/login",
  },
  openGraph: {
    ...openGraphBase,
    title: "Sign In | PERM Tracker",
    description: "Sign in to PERM Tracker.",
    url: "/login",
  },
  // Auth pages shouldn't appear in SERPs. `noindex` is the correct signal per
  // Google (robots.txt Disallow ≠ noindex — Disallow blocks crawl, Google may
  // still index a Disallowed URL from inbound links). Keep `follow: true` so
  // any internal links from this page remain discoverable.
  robots: { index: false, follow: true },
};

/**
 * Sign in: the form, and beside it where DOL is now, the news someone coming back wants while they type. No pitch: they
 * already have an account. On a phone the form comes first and nothing sits above it.
 */
export default async function LoginPage() {
  const where = await getDolPosition();
  return (
    <AuthSplit
      label="Where DOL is"
      picture={<SigninPicture month={where.month} />}
      // The picture says the month, so the row under it holds the other two.
      figures={dolFigures({ ...where, month: null })}
      figuresTitle={dolFiguresTitle(where)}
      form={
        <div className="w-full max-w-md">
          <LoginPageClient />
        </div>
      }
    />
  );
}
