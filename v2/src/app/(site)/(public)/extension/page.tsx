import { NextTool } from "@/components/tools/NextTool";
import { Fragment } from "react";
/**
 * The browser extension: what its toolbar popup looks up, what it shows on a
 * job posting, where it works, and exactly what it sends. The store listing's
 * privacy link points at #privacy here.
 *
 * The example panel is real: the extension's own wording (extension/src/
 * model.ts) applied to today's answer for one employer, so this page can't
 * describe a panel the extension doesn't draw. The sites listed are read from
 * the extension's site table for the same reason.
 */

import type { Metadata } from "next";
import Link from "next/link";
import {
  BriefcaseIcon,
  CursorClickIcon,
  EyeSlashIcon,
  HardDrivesIcon,
  HardDriveIcon,
  IdentificationCardIcon,
  StampIcon,
  KeyboardIcon,
  MagnifyingGlassIcon,
  PaperPlaneTiltIcon,
  ProhibitIcon,
  PuzzlePieceIcon,
  ShieldCheckIcon,
  UserCircleIcon,
} from "@phosphor-icons/react/ssr";

import { lookupEmployer } from "@/lib/api/employerLookup";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { SITES } from "../../../../../extension/src/extract";
import { USCIS_READING_ENABLED, USCIS_BACKGROUND_READING } from "../../../../../extension/src/uscis/flags";
import { EXTENSION_PRIORITY_PRIVACY_LINE, EXTENSION_TOKEN_PRIVACY_LINE, USCIS_READING_PRIVACY_LINE } from "../../../../../extension/src/uscis/policy";
import { VISA_READING_PRIVACY_LINE } from "../../../../../extension/src/visa/policy";
import {
  TYPED_RECEIPT_PRIVACY_LINE,
  TYPED_RECEIPT_PRIVACY_LINE_OFF,
  TYPED_RECEIPT_STATUS_ENABLED,
} from "../../../../../extension/src/typedReceipt";
import { panelFor, type PanelModel } from "../../../../../extension/src/model";
import type { LookupAnswer } from "../../../../../extension/src/api";
import { buttonVariants } from "@/components/ui/button";
import { ExtensionTour } from "@/components/marketing/ExtensionTour";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { CHROME_STORE_URL } from "@/lib/extensionStore";
import { CARD_TITLE, PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";
import { FoldCaret } from "@/components/data/Fold";
import { MoreText } from "@/components/data/MoreText";

/** The employer the example panel shows. */
const EXAMPLE = "Google";

const TITLE = "PERM Tracker for Chrome: Cases and Sponsors";
const DESCRIPTION =
  "A free Chrome extension: look up PERM, wage, H-1B and USCIS receipt cases and the visa bulletin, follow your cases, and see a job posting's sponsor record.";

// The card pictures this page with "Not on the Chrome Web Store yet": render it again when CHROME_STORE_URL is set.
export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/extension" },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: "/extension" },
}, "extension");

/** The example's figures move with DOL's records; a day is plenty. */
export const revalidate = 86400;


async function examplePanel(): Promise<PanelModel | null> {
  try {
    const r = await lookupEmployer(EXAMPLE);
    if (!r.ok || r.data.match !== "exact") return null;
    return panelFor({ kind: "answer", answer: { data: r.data, meta: r.meta } as LookupAnswer });
  } catch {
    return null;
  }
}

function ExamplePanel({ model }: { model: PanelModel }) {
  return (
    <figure className="mx-auto w-full max-w-sm">
      <div className="border-border bg-card border">
        <div className="flex items-center gap-3 border-b-2 border-border px-4 py-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- the site's own mark, a static SVG */}
          <img src="/icon.svg" alt="" width={28} height={28} className="size-7" />{" "}
          <span className="font-heading text-base font-bold">PERM Tracker</span>
        </div>{" "}
        <div className="px-4 py-4">
          <p className="font-heading text-lg font-bold leading-snug [overflow-wrap:anywhere]">{keepWhole(model.title)}</p>{" "}
          <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-3 gap-y-2">
            {model.rows.map((r) => (
              <div key={r.label} className="contents">
                <dt className="text-sm text-muted-foreground">{keepWhole(r.label)}</dt>{" "}
                <dd className="text-right text-base font-bold tabular-nums">
                  {r.value}
                  {r.note ? <span className="block text-sm font-normal text-muted-foreground">{keepWhole(r.note)}</span> : null}
                </dd>{" "}
              </div>
            ))}
          </dl>{" "}
          {model.link ? (
            <p className="mt-3">
              <a href={model.link.href} className="font-bold link inline-flex min-h-11 items-center">
                {keepWhole(model.link.text)}
              </a>
            </p>
          ) : null}{" "}
          {model.footer ? <p className="mt-3 text-sm text-muted-foreground">{model.footer}</p> : null}
        </div>
      </div>{" "}
      <figcaption className="mt-3 text-center text-sm text-muted-foreground">
        The panel on a {EXAMPLE} posting, with today&rsquo;s figures.
      </figcaption>
    </figure>
  );
}

/** A drawing for each row of the privacy list, by its name. */
const SENT_ICONS: Record<string, typeof ShieldCheckIcon> = {
  "What's sent": PaperPlaneTiltIcon,
  "What isn't": ProhibitIcon,
  "What's kept here": HardDriveIcon,
  "On our side": HardDrivesIcon,
  "A typed receipt": KeyboardIcon,
  "Your USCIS account": IdentificationCardIcon,
  "Your visa status": StampIcon,
  Tracking: EyeSlashIcon,
};

/** A long explanation as short paragraphs, its sentences and their order untouched: about 45 words to each. */
function paragraphs(text: string): string[] {
  const out: string[] = [];
  for (const sentence of text.split(/(?<=\.) (?=[A-Z])/)) {
    const last = out.at(-1);
    if (last !== undefined && `${last} ${sentence}`.split(" ").length <= 45) out[out.length - 1] = `${last} ${sentence}`;
    else out.push(sentence);
  }
  return out;
}

/** A row's words: the first paragraph in view, the rest of a long one a tap away. */
function Meaning({ paras: [first, ...rest] }: { paras: string[] }) {
  if (rest.length === 0) return <p>{keepWhole(first)}</p>;
  return (
    <MoreText gist={first}>
      {rest.map((para) => (
        <p key={para}>{keepWhole(para)}{" "}</p>
      ))}
    </MoreText>
  );
}

const SENT: Array<[string, string]> = [
  ["What's sent", "What you type in the popup, or the employer's name as a posting prints it, to permtracker.app, with the extension's version number. Once you sign in, your account's requests also carry this browser's sign-in token. Never your password."],
  ["What isn't", "The page's address, the job's title or text, your browsing, and cookies. A posting's text is read on the page for what it says about sponsorship, and never sent."],
  ["What's kept here", "Each employer answer, in your browser's session storage for six hours, cleared when the browser closes. Once you sign in, this browser's token, in the extension's own storage until you sign out."],
  [
    "On our side",
    `A daily count of lookups. Like any site, our web server keeps a request log for 14 days, and each line holds your connection's address and what was asked. ${
      TYPED_RECEIPT_STATUS_ENABLED ? "A lookup carries no account, apart from a signed-in receipt's status (below)." : "A lookup carries no account."
    } ${EXTENSION_TOKEN_PRIVACY_LINE} Signing out in the extension, or at permtracker.app/settings/extension, deletes it. ${EXTENSION_PRIORITY_PRIVACY_LINE} Requests reach us through Cloudflare, like every visit to this site.`,
  ],
  // A typed receipt's status for a signed-in browser ships behind its switch (extension/src/typedReceipt.ts); until the
  // owner approves its line, this says what ships.
  ["A typed receipt", TYPED_RECEIPT_STATUS_ENABLED ? TYPED_RECEIPT_PRIVACY_LINE : TYPED_RECEIPT_PRIVACY_LINE_OFF],
  // Reading the person's own USCIS account ships behind its switch (extension/src/uscis/flags.ts), on while the
  // Privacy Policy carries its line; off, this says what ships.
  USCIS_READING_ENABLED
    ? ["Your USCIS account", USCIS_READING_PRIVACY_LINE]
    : ["Your USCIS account", "Never opened or read. USCIS's account terms don't allow outside tools there."],
  // Said before the reading is switched on (extension/src/visa/flags.ts): the switch waits for this line.
  ["Your visa status", VISA_READING_PRIVACY_LINE],
  ["Tracking", "None. There are no analytics, no ads and no third parties."],
];

const PERMISSIONS: Array<[string, string]> = [
  ["Read the six job sites", "To read the employer's name on a posting, and what the posting says about sponsorship. On LinkedIn the whole site is matched, since it opens a posting from the feed without a new page. Anywhere that isn't a posting, nothing is read."],
  ["Active tab, and scripting", "Only when you choose Check the employer on this page in the popup: it reads that one page's posting, once."],
  ["Identity", "Opens Chrome's own sign-in window for permtracker.app when you choose Sign in. It reads nothing from your Google account or your browser's profile."],
  ["Storage", "The six-hour session cache, a signed-in browser's token, and any numbers you save, with their nicknames."],
  ["Context menus", "Adds one right-click item on selected text, which opens that case or receipt number's page. Other selected text isn't sent."],
  ...(USCIS_READING_ENABLED
    ? ([
        ["Your USCIS account's site", "Asked for only when you turn on USCIS account reading, never at install: to read the case information your own account page receives, and, with Keep reading while the tab is closed on, to ask your account for your cases every 10 minutes. Turning reading off gives it back."],
        ["Alarms", "Wakes the extension every six hours to check whether your saved USCIS details are over a week old, for the reminder you can turn off, and, with Keep reading while the tab is closed on, every 10 minutes to read your USCIS account."],
        ...(USCIS_BACKGROUND_READING
          ? ([["Notifications", "Asked for only when you tick the line for Keep reading while the tab is closed, never at install: one notice when USCIS signs you out, with a button that opens your account. Unticking it gives it back."]] as Array<[string, string]>)
          : []),
      ] as Array<[string, string]>)
    : []),
  ["permtracker.app", "The one server it asks."],
];

/** The popup, drawn by its own code (extension/store/build.mjs): a lookup, and a sample account signed in. */
const POPUP: Array<{ src: string; alt: string; caption: string }> = [
  {
    src: "/images/extension/popup-lookup.webp",
    alt: "The extension's toolbar popup with Microsoft Corporation typed in the box: 6,914 PERM cases published, 99% certified of decided cases, 598 waiting at DOL, the newest PERM filing on September 16, 2026, 110,880 H-1B applications, and a link to the full record.",
    caption: "A lookup from the toolbar: a case number, a receipt, a receipt block or an employer.",
  },
  {
    src: "/images/extension/popup-cases.webp",
    alt: "The popup signed in to a sample account with made-up employers: an I-485 with an evidence request due in 5 days, its receipt's last status we saw, and its EB-2 India bulletin line; below it, an I-140 with its filing deadline.",
    caption: "Signed in: each case's next deadline, its receipts and its bulletin line (a sample account).",
  },
];

/** The job sites one way of working covers, each a tile the eye can find its own in. */
function SiteTiles({ names }: { names: readonly string[] }) {
  return (
    <ul className="mt-2 flex flex-wrap gap-2">
      {names.map((n) => (
        <Fragment key={n}>
          {" "}
          <li className="border-2 border-border bg-card px-2.5 py-1 font-heading text-sm font-bold">{n}</li>
        </Fragment>
      ))}
    </ul>
  );
}

export default async function ExtensionPage() {
  const model = await examplePanel();
  const sites = SITES.map((s) => s.label);

  return (
    <>
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
      <header className="grid grid-cols-1 items-center gap-10 pt-10 [&>*]:min-w-0 sm:pt-12 lg:grid-cols-[1.2fr_1fr]">
        <div>
          <PagePicture name="plug" />{" "}
          <h1 className={PAGE_TITLE}>PERM Tracker for Chrome</h1>{" "}
          <p className="mt-4 max-w-xl text-lg leading-relaxed text-soft">
            <KeepWhole>
              {"Look up a PERM case, a wage request, an H-1B filing, a USCIS receipt or the visa bulletin from your " +
                "toolbar. Free."}
            </KeepWhole>
          </p>{" "}
          <p className="mt-3 max-w-xl text-base leading-relaxed text-soft">
            <KeepWhole>
              {"Once you sign in, it follows your saved cases. On a job posting, it shows whether that employer " +
                "sponsors green cards and H-1Bs."}
            </KeepWhole>
          </p>{" "}
          <div className="mt-6">
            {CHROME_STORE_URL ? (
              <a
                href={CHROME_STORE_URL}
                className={buttonVariants({ variant: "default", size: "lg" })}
              >
                <PuzzlePieceIcon weight="bold" className="size-5" aria-hidden="true" />{" "}
                Add to Chrome
              </a>
            ) : (
              <p className="inline-flex items-center gap-2 bg-tint px-4 py-3 text-base font-bold border-2 border-border">
                <PuzzlePieceIcon weight="bold" className="size-5 shrink-0" aria-hidden="true" />{" "}
                Free. Not on the Chrome Web Store yet.
              </p>
            )}
          </div>
        </div>{" "}
        {model ? <ExamplePanel model={model} /> : null}
      </header>
    </div>{" "}
    {/* The three answers the panel gives, each over an example posting. */}
    <div className="mt-14">
      <ExtensionTour />
    </div>{" "}
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      <section className="mt-14" aria-labelledby="toolbar">
        <h2 id="toolbar" className={SECTION_TITLE}>
          From the toolbar
        </h2>{" "}
        <div className="mt-5 grid grid-cols-1 gap-6 [&>*]:min-w-0 lg:grid-cols-2">
          {POPUP.map((p) => (
            <figure key={p.src}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a fixed picture of the extension, sized here */}
              <img src={p.src} alt={p.alt} width={1280} height={800} loading="lazy" className="h-auto w-full border-2 border-border" />{" "}
              <figcaption className="mt-2 text-base text-soft">{keepWhole(p.caption)}</figcaption>
            </figure>
          ))}
        </div>{" "}
        <ul className="mt-6 grid grid-cols-1 gap-4 [&>*]:min-w-0 md:grid-cols-2">
          <li className="flex gap-4 bg-tint p-5 border-2 border-border">
            <MagnifyingGlassIcon weight="bold" className="size-7 shrink-0 text-primary-text" aria-hidden="true" />{" "}
            <div>
              <p className="font-heading text-lg font-bold">Look it up</p>{" "}
              <p className="mt-1 text-base leading-relaxed text-soft">
                <KeepWhole>
                  {"Type a DOL case number, a USCIS receipt, a receipt block or an employer's name, or ask for a visa " +
                    "bulletin line. Each answer gives its date and links to its page here." +
                    (TYPED_RECEIPT_STATUS_ENABLED ? " Once you sign in, a receipt also shows the last status we saw." : "")}
                </KeepWhole>
              </p>
            </div>
          </li>{" "}
          <li className="flex gap-4 bg-tint p-5 border-2 border-border">
            <UserCircleIcon weight="bold" className="size-7 shrink-0 text-primary-text" aria-hidden="true" />{" "}
            <div>
              <p className="font-heading text-lg font-bold">Signed in</p>{" "}
              <p className="mt-1 text-base leading-relaxed text-soft">
                <KeepWhole>
                  {"Sign in the way you sign in here: Google, a password or an emailed code. Waiting on your own case? See its " +
                    "status, receipts and next step. Managing cases? See each one's next deadline. Watch a case or a receipt " +
                    "by email, and stop any alert, from there."}
                </KeepWhole>
              </p>
            </div>
          </li>
        </ul>
      </section>

      <section className="mt-14" aria-labelledby="where">
        <h2 id="where" className={SECTION_TITLE}>
          Where the extension works
        </h2>{" "}
        <ul className="mt-5 grid grid-cols-1 gap-4 [&>*]:min-w-0 md:grid-cols-2">
          <li className="flex gap-4 bg-tint p-5 border-2 border-border">
            <BriefcaseIcon weight="bold" className="size-7 shrink-0 text-primary-text" aria-hidden="true" />{" "}
            <div>
              <p className="font-heading text-lg font-bold">On its own</p>{" "}
              <SiteTiles names={sites} />{" "}
              <p className="mt-3 text-base leading-relaxed text-soft">
                The panel opens at the bottom right of a posting, and quotes the posting when it says it won&rsquo;t
                sponsor or wants U.S. citizens.
              </p>
            </div>
          </li>{" "}
          <li className="flex gap-4 bg-tint p-5 border-2 border-border">
            <CursorClickIcon weight="bold" className="size-7 shrink-0 text-primary-text" aria-hidden="true" />{" "}
            <div>
              <p className="font-heading text-lg font-bold">With a click</p>{" "}
              <SiteTiles names={["Greenhouse", "Lever", "Ashby", "Workday", "Most company career sites"]} />{" "}
              <p className="mt-3 text-base leading-relaxed text-soft">
                Any other job page that names its employer for search engines.
                Click PERM Tracker in the toolbar, then Check the employer on this page. It reads a job open in
                Google&rsquo;s results the same way, and only on that click, never while you search.
              </p>
            </div>
          </li>
        </ul>
      </section>

      <section id="privacy" className="mt-14 scroll-mt-24" aria-labelledby="privacy-h">
        <h2 id="privacy-h" className={`flex items-center gap-3 ${SECTION_TITLE}`}>
          <ShieldCheckIcon weight="bold" className="size-7 shrink-0 text-primary-text" aria-hidden="true" />{" "}
          Privacy
        </h2>{" "}
        <dl className="mt-5 divide-y divide-border bg-tint">
          {SENT.map(([term, meaning]) => {
            const Icon = SENT_ICONS[term] ?? ShieldCheckIcon;
            return (
              <div key={term} className="grid grid-cols-1 gap-2 px-5 py-4 sm:grid-cols-[14rem_1fr] sm:gap-6">
                <dt className="flex items-center gap-3 self-start font-heading text-lg font-bold">
                  <Icon className="size-8 shrink-0" weight="duotone" aria-hidden="true" />{" "}
                  {term}
                </dt>{" "}
                <dd className="text-base leading-relaxed text-soft">
                  <Meaning paras={paragraphs(meaning)} />
                </dd>
              </div>
            );
          })}
        </dl>{" "}
        <h3 className="mt-8 font-heading text-lg font-bold">What the extension asks Chrome for, and why</h3>{" "}
        {/* Each permission by name, its reason one press away. */}
        <ul className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2 [&>*]:min-w-0">
          {PERMISSIONS.map(([term, meaning]) => (
            <li key={term} className="self-start border-2 border-border bg-tint">
              <details className="group/fold group">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 font-heading text-base font-bold [&::-webkit-details-marker]:hidden">
                  {term} <FoldCaret />
                </summary>{" "}
                <div className="space-y-3 px-4 pb-4 text-base leading-relaxed text-soft">
                  {paragraphs(meaning).map((para) => (
                    <p key={para}>{keepWhole(para)}{" "}</p>
                  ))}
                </div>
              </details>
            </li>
          ))}
        </ul>{" "}
        <p className="mt-4 max-w-3xl text-base leading-relaxed text-soft">
          The rest of how this site handles data is in the{" "}
          <Link href="/privacy" className="font-bold link">
            privacy policy
          </Link>
          . Questions go to{" "}
          <a href="mailto:support@permtracker.app?subject=Chrome%20extension" className="font-bold link">
            support@permtracker.app
          </a>
          .
        </p>
      </section>

      <NextTool href="/perm-case-alerts">Follow your case by email</NextTool>{" "}

      <section className="mt-14 border-2 shadow-hard p-5 sm:p-6 bg-card border-border">
        <h2 className={CARD_TITLE}>Building your own?</h2>{" "}
        <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
          The job-posting panel asks one endpoint, <code className="font-mono">/v1/lookup/employer</code>, and it needs
          no key. It&rsquo;s documented with the rest of the{" "}
          <Link href="/developers" className="font-bold link">
            API
          </Link>
          . PERM Tracker isn&rsquo;t affiliated with the U.S. government, and nothing here is legal advice.
        </p>
      </section>
    </div>
    </>
  );
}
