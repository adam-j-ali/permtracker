import type { Metadata } from "next";

import { openGraphBase } from "@/lib/openGraphBase";
import { getDolPosition } from "@/lib/db/dolPosition";
import { AuthSplit } from "@/components/auth/AuthSplit";
import { dolFigures, dolFiguresTitle } from "@/components/auth/dolFigures";
import { SignupPicture } from "@/components/auth/SignupPicture";
import { SignupPageClient } from "./SignupPageClient";

// Daily, the same window every data page uses, AND force-static. The (auth)
// layout's Convex provider reads cookies, and one cookie read makes a route
// dynamic no matter what `revalidate` says: without force-static, /signup
// serves `private, no-cache, no-store` and renders on every hit.
// force-static makes the cookie read a no-op at render
// (the same shape /login uses), while `revalidate` keeps the live DOL figure
// on the left refreshing daily and on the DOL-change hook. Signed-in
// visitors never reach this render: the proxy redirects them to /dashboard.
export const dynamic = "force-static";
export const revalidate = 86400;

export const metadata: Metadata = {
  title: "Make a Free Account",
  description:
    "We watch your case and email you the day it moves. Managing cases? Every deadline is worked out from the dates you enter. Free, with no credit card.",
  alternates: {
    canonical: "/signup",
  },
  openGraph: {
    ...openGraphBase,
    title: "Make a Free Account | PERM Tracker",
    description: "We watch your case and email you the day it moves. Free, with no credit card.",
    url: "/signup",
  },
  // See login/page.tsx for the noindex+follow rationale (Google: Disallow ≠ noindex).
  robots: { index: false, follow: true },
};

/**
 * Sign up: what an account shows on the left, the form on the right (AuthSplit). The left half is the app drawn from its
 * own sample data and where DOL is today, dated, from the same reader /today prints. Nothing on it is invented: no
 * testimonial, no count of users.
 */
export default async function SignupPage() {
  const where = await getDolPosition();
  return (
    <AuthSplit
      label="What an account shows"
      picture={<SignupPicture />}
      figures={dolFigures(where)}
      figuresTitle={dolFiguresTitle(where)}
      form={
        <div className="w-full max-w-xl">
          <SignupPageClient />
        </div>
      }
    />
  );
}
