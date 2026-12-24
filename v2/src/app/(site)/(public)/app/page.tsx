/**
 * The PERM Tracker app: how to put the site on a phone's home screen or among a computer's apps, which is the app
 * (the owner's plan, Nov 2026: the web app and the home-screen install first).
 *
 * The box at the top reads this browser (src/components/pwa/InstallPanel.tsx): Chrome, Edge and Samsung Internet
 * hand over their own install prompt and get one button; an iPhone, Firefox or a browser that hasn't offered it yet
 * gets its own steps in a line; an installed copy says so. Every device's steps are below it, drawn, so the page
 * answers with scripts off and for whoever it's shared with.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { BellRingingIcon, ArrowsClockwiseIcon, HouseIcon, TrashIcon } from "@phosphor-icons/react/ssr";

import { InstallPanel } from "@/components/pwa/InstallPanel";
import { HomeScreenPicture } from "@/components/pwa/HomeScreenPicture";
import { StepPicture } from "@/components/pwa/StepPicture";
import { DEVICES, GUIDES } from "@/lib/pwa/installSteps";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { cn } from "@/lib/utils";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";

const TITLE = "PERM Tracker app: add it to your home screen";
const DESCRIPTION =
  "Put PERM Tracker on the home screen of an iPhone or Android phone, or install it on a computer. Each step is drawn, browser by browser.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: "/app" },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: "/app" },
  },
  "app",
);

const CHANGES = [
  { icon: HouseIcon, text: "It opens full screen at the homepage, or at your cases once you’re signed in." },
  { icon: BellRingingIcon, text: "On an iPhone or iPad, browser notifications for a case or the visa bulletin work only from the home screen." },
  { icon: ArrowsClockwiseIcon, text: "It’s the site itself, so it’s always up to date. Nothing comes from an app store." },
  { icon: TrashIcon, text: "To remove it, press and hold the icon and choose Remove. On a computer, uninstall it from its window’s menu." },
] as const;

export default function AppPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      <header className="grid grid-cols-1 items-center gap-10 pt-10 [&>*]:min-w-0 sm:pt-12 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <PagePicture name="bell" />{" "}
          <h1 className={PAGE_TITLE}>PERM Tracker app</h1>{" "}
          <p className="mt-4 max-w-xl text-lg leading-relaxed text-soft">
            Put PERM Tracker on your phone&rsquo;s home screen, or with your computer&rsquo;s apps. It opens full screen,
            like an app, with no app store.
          </p>{" "}
          <section aria-labelledby="this-device-h" className="object mt-6 max-w-xl p-5 sm:p-6">
            <h2 id="this-device-h" className="font-heading text-xl font-bold">
              On this device
            </h2>{" "}
            <InstallPanel where="page" className="mt-3" />
          </section>
        </div>{" "}
        <HomeScreenPicture />
      </header>{" "}
      {DEVICES.map((device) => (
        <section key={device.id} id={device.id} aria-labelledby={`${device.id}-h`} className="mt-16 scroll-mt-24 sm:mt-20">
          <h2 id={`${device.id}-h`} className="font-heading text-2xl font-bold">
            {device.title}
          </h2>{" "}
          {device.guides.map((key) => {
            const guide = GUIDES[key];
            const one = guide.steps.length === 1;
            return (
              <div key={key} className="mt-6">
                <h3 className="font-heading text-lg font-bold">In {guide.browser}</h3>{" "}
                <ol className={cn("mt-4 grid grid-cols-1 gap-6 [&>*]:min-w-0", one ? "md:grid-cols-1" : "md:grid-cols-3")}>
                  {guide.steps.map((step, i) => (
                    <li key={step.text} className={cn(one && "grid grid-cols-1 items-center gap-4 [&>*]:min-w-0 md:grid-cols-3 md:gap-6")}>
                      <StepPicture picture={step.picture} alt={step.alt} />{" "}
                      <p className={cn("flex gap-3 text-base leading-relaxed", one ? "md:col-span-2" : "mt-3")}>
                        {one ? null : (
                          <span
                            aria-hidden="true"
                            className="inline-flex size-8 shrink-0 items-center justify-center bg-foreground font-heading text-base font-bold text-background"
                          >
                            {i + 1}
                          </span>
                        )}{" "}
                        <span>
                          <span className="font-bold">{step.text}</span>
                          {step.note ? <span className="block text-soft">{step.note}</span> : null}
                        </span>
                      </p>
                    </li>
                  ))}
                </ol>
              </div>
            );
          })}
          {device.id === "iphone" ? (
            <p className="mt-6 max-w-prose text-base leading-relaxed text-soft">
              In Edge or Firefox on an iPhone, Share is in the browser&rsquo;s menu. A page opened inside another app,
              such as Facebook or Instagram, has to be opened in the browser first.
            </p>
          ) : null}
          {device.id === "computer" ? (
            <p className="mt-6 max-w-prose text-base leading-relaxed text-soft">
              Firefox on a computer can&rsquo;t add sites as apps. Use Chrome, Edge or Safari for this.
            </p>
          ) : null}
        </section>
      ))}{" "}
      <section aria-labelledby="changes-h" className="mt-16 sm:mt-20">
        <h2 id="changes-h" className="font-heading text-2xl font-bold">
          Once it&rsquo;s added
        </h2>{" "}
        <ul className="mt-5 grid grid-cols-1 gap-4 [&>*]:min-w-0 md:grid-cols-2">
          {CHANGES.map(({ icon: Icon, text }) => (
            <li key={text} className="flex gap-4 bg-tint p-5">
              <Icon weight="bold" aria-hidden="true" className="size-7 shrink-0 text-primary-text" />{" "}
              <p className="text-base leading-relaxed">{text}</p>
            </li>
          ))}
        </ul>{" "}
        <p className="mt-6 max-w-prose text-base leading-relaxed text-soft">
          Want it in your browser instead? There&rsquo;s{" "}
          <Link href="/extension" className="link font-bold">
            PERM Tracker for Chrome
          </Link>
          , and{" "}
          <Link href="/perm-case-alerts" className="link font-bold">
            email alerts
          </Link>{" "}
          for any case.
        </p>{" "}
        <p className="mt-2 max-w-prose text-base leading-relaxed text-soft">
          Looking at other apps first? See the{" "}
          <Link href="/compare/uscis-apps" className="link font-bold">
            USCIS case tracker apps compared
          </Link>
          .
        </p>
      </section>
    </div>
  );
}
