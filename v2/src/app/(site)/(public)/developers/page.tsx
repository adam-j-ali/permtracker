/**
 * The API and the MCP server, for people building on the data.
 *
 * The endpoint list, the tool list, the address and the plan's limits are
 * read from the modules the API itself runs on (src/lib/api/openapi.ts and
 * convex/lib/apiPlans.ts), so this page can't describe an endpoint or a
 * limit that isn't there.
 */

import type { Metadata } from "next";
import {
  ArrowRightIcon,
  BroadcastIcon,
  CalendarCheckIcon,
  CaretDownIcon,
  DatabaseIcon,
  DownloadSimpleIcon,
  EyeIcon,
  KeyIcon,
  PaperPlaneTiltIcon,
  PlugsConnectedIcon,
  ProhibitIcon,
  SealCheckIcon,
  TerminalWindowIcon,
} from "@phosphor-icons/react/ssr";
import { Fragment } from "react";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { API_LIVE_DAILY_CAP, API_PLANS, GRANTABLE_SCOPES, SCOPE_LABELS } from "@convex/lib/apiPlans";
import { RETRY_DELAYS_MS, WEBHOOK_EVENTS, WEBHOOK_EVENT_LABELS } from "@convex/lib/webhookSign";
import { API_CHANGES } from "@/lib/api/changes";
import { API_ERRORS, errorAnchor } from "@/lib/api/errors";
import { API_BASE, API_VERSION, ENDPOINTS, MCP_URL, TAGS } from "@/lib/api/openapi";
import { receiptLookupOpen } from "@/lib/api/receiptLookupOpen";
import { longDate } from "@convex/lib/months";
import { SANDBOX_CASE_NUMBERS } from "@/lib/api/sandbox";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { ListPages } from "@/components/ui/list-pages";
import { FoldClose } from "@/components/ui/fold-close";
import { ScrollBox } from "@/components/ui/scroll-box";
import { ChapterFold } from "@/components/entities/ChapterFold";
import { OpenOnHash } from "@/components/legal/OpenOnHash";
import { BoldPicture } from "@/components/ui/bold-picture";
import { CodeWindow } from "@/components/marketing/CodeWindow";
import { CodeBlock } from "@/components/developers/CodeBlock";
import { tagIcon } from "@/components/developers/tagIcon";
import { webApiSchema } from "@/components/developers/webApiSchema";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { NextTool } from "@/components/tools/NextTool";
import { getFAQPageSchema } from "@/lib/structuredData";
import { StageBand } from "@/components/scroll/StageBand";
import { keepWhole } from "@/components/ui/keep-whole";
import { OPEN_DATA_CREDIT } from "@/lib/openData";
import { agencyNames } from "@/lib/sourceAgencies";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { formatInt } from "@/lib/format";
import { FoldCaret } from "@/components/data/Fold";
import { SectionFold } from "@/components/ui/section-fold";
import { PagePicture } from "@/components/ui/page-picture";

/** A code name wraps at its own joints (`rate_limited`, `case.status_changed`), never mid-word. */
const breakable = (name: string) =>
  name.split(/(?<=[_.])/).map((part, i) => (
    <Fragment key={i}>
      {part}
      <wbr />
    </Fragment>
  ));

const TITLE = "Immigration Data API: PERM, H-1B, USCIS";
const DESCRIPTION =
  "A free API for US immigration data: PERM, prevailing wage, H-1B, USCIS, consulate, court and visa bulletin records as JSON, with webhooks.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: "/developers" },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: "/developers" },
  },
  "developers",
);

export const dynamic = "force-static";

/**
 * A real answer from the keyless lookup, kept as printed (the site's own address in place of the local server it
 * was asked on), with the day it was asked. Ask again and replace both when the figures in it change much.
 */
const SAMPLE_ASKED = "October 22, 2026";
const SAMPLE_COMMAND = `curl "${API_BASE}/lookup/employer?name=Google"`;
const SAMPLE_ANSWER = "{\n  \"data\": {\n    \"query\": \"Google\",\n    \"match\": \"exact\",\n    \"employer\": {\n      \"name\": \"Google LLC\",\n      \"slug\": \"google-llc\",\n      \"url\": \"https://permtracker.app/perm-employers/google-llc\",\n      \"page\": \"perm\",\n      \"perm\": {\n        \"published\": 1617,\n        \"certified\": 1608,\n        \"denied\": 4,\n        \"certifiedShare\": 0.998,\n        \"pending\": 15,\n        \"newestFiling\": \"2026-09-25\",\n        \"filingsLast12Months\": 15\n      },\n      \"h1bLcas\": 66768,\n      \"wageRequests\": null\n    },\n    \"shareFloor\": 30\n  },\n  \"meta\": {\n    \"source\": \"U.S. Department of Labor, OFLC PERM and LCA disclosure files (decided cases) and FLAG case status (pending)\",\n    \"asOf\": \"2026-06-30\",\n    \"url\": \"https://permtracker.app/perm-employers/google-llc\"\n  }\n}";

/** What the API covers, in the words people search: one sentence, one call and the fold that lists the rest. */
const COVERS: ReadonlyArray<{ title: string; tag: string; says: string; call: string }> = [
  { title: "PERM case status API", tag: "Cases", says: "One case by its number: status, filing date, employer and, once decided, DOL's record.", call: "/cases/{caseNumber}" },
  { title: "H-1B and LCA data API", tag: "Employers, law firms and occupations", says: "The spread of H-1B wages for an occupation, from the labor condition applications filed for it.", call: "/wages/lca" },
  { title: "Prevailing wage API", tag: "Employers, law firms and occupations", says: "DOL's four prevailing wage levels for an occupation, by state.", call: "/wages/levels" },
  { title: "USCIS data API", tag: "USCIS", says: "USCIS's posted processing times by form and office, its I-140 and I-485 figures and more.", call: "/uscis/processing-times" },
  { title: "Visa bulletin API", tag: "Visa bulletin", says: "Each month's visa bulletin charts as printed, back to June 2005.", call: "/visa-bulletin" },
  { title: "Consulate and immigration court data API", tag: "Consulates", says: "Each consulate's interview line, and each immigration court's cases waiting and decisions.", call: "/consulates" },
];

/** The id of a family's fold, which a card above links to and `OpenOnHash` opens. */
const foldId = (tag: string) => `api-${tag.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

/** One figure drawn large beside what it counts. */
function Stat({ icon: Icon, figure, words }: { icon: typeof DatabaseIcon; figure: string; words: string }) {
  return (
    <li className="flex items-center gap-3 border-2 border-border bg-card p-3">
      <Icon className="size-10 shrink-0 text-data-info-ink" weight="duotone" aria-hidden="true" />{" "}
      <span className="min-w-0">
        <span className="block font-heading text-2xl font-bold tabular-nums">{figure}</span>{" "}
        <span className="block text-base leading-snug text-soft">{words}</span>
      </span>
    </li>
  );
}

/** The rest of an explanation, one press away. The words stay in the served page. */
function More({ summary, children }: { summary: string; children: React.ReactNode }) {
  return (
    <details className="group/fold mt-2 max-w-2xl">
      <summary className="link inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-base font-bold [&::-webkit-details-marker]:hidden">
        {summary} <FoldCaret />
      </summary>{" "}
      <div className="space-y-3 text-base leading-relaxed text-soft">{children}</div>
    </details>
  );
}

/** "1 minute", "5 minutes", "2 hours": a retry wait, said plainly. */
function wait(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return minutes === 1 ? "1 minute" : `${minutes} minutes`;
  const hours = Math.round(minutes / 60);
  return hours === 1 ? "1 hour" : `${hours} hours`;
}

const WEBHOOK_EXAMPLE = `POST https://example.com/hooks/perm
webhook-id: msg_jd7abc123
webhook-timestamp: 1791561600
webhook-signature: v1,K5oZ...base64...=

{
  "type": "case.status_changed",
  "version": 2,
  "timestamp": "2026-10-09T16:05:00.000Z",
  "data": {
    "caseNumber": "G-100-26045-123456",
    "program": "perm",
    "from": "ANALYST REVIEW",
    "to": "CERTIFIED",
    "isFinal": true,
    "observedOn": "2026-10-09",
    "url": "https://permtracker.app/perm-case-status?case=G-100-26045-123456"
  }
}`;

const VERIFY_EXAMPLE = `import { createHmac, timingSafeEqual } from "node:crypto";

// secret: the whsec_... value shown when you made the endpoint
export function verify(secret, headers, rawBody) {
  const key = Buffer.from(secret.slice("whsec_".length), "base64");
  const signed = \`\${headers["webhook-id"]}.\${headers["webhook-timestamp"]}.\${rawBody}\`;
  const want = createHmac("sha256", key).update(signed).digest("base64");
  const age = Math.abs(Date.now() / 1000 - Number(headers["webhook-timestamp"]));
  return age < 300 && headers["webhook-signature"].split(" ").some((s) => {
    const got = s.split(",")[1] ?? "";
    return got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
  });
}`;

/** The newest versions stand open; the earlier ones wait behind one line. */
const NEWEST_SHOWN = 3;

/** Names and what each means, as a two-column table. */
function Pairs({ label, heads, rows }: { label: string; heads: [string, string]; rows: ReadonlyArray<readonly [string, string]> }) {
  return (
    <table className="mt-4 w-full border-t-2 border-[var(--object-border)] text-left text-sm">
      <caption className="sr-only">{label}</caption>
      <thead className="bg-muted">
        <tr>
          <th scope="col" className="px-3 py-2 font-bold">{heads[0]}{" "}</th>
          <th scope="col" className="px-3 py-2 font-bold">{heads[1]}{" "}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {rows.map(([name, what]) => (
          <tr key={name} className="align-top">
            <th scope="row" className="px-3 py-2 font-mono font-bold"><span className="block min-w-[7rem] [overflow-wrap:anywhere]">{breakable(name)}</span>{" "}</th>
            <td className="px-3 py-2 text-base leading-snug">{keepWhole(what)}{" "}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Change({ change }: { change: (typeof API_CHANGES)[number] }) {
  return (
    <li className="border-2 border-border bg-card p-4">
      <p className="font-heading text-lg font-bold">
        Version {change.version}, {longDate(change.date) ?? change.date}
      </p>{" "}
      <ul className="mt-2 list-disc space-y-1 pl-5 text-base leading-relaxed">
        {change.changes.map((line) => (
          <li key={line}>{keepWhole(line)}{" "}</li>
        ))}
      </ul>
    </li>
  );
}

export default function DevelopersPage() {
  const free = API_PLANS.free;
  const plus = API_PLANS.plus;
  const steps: Array<{ title: string; icon: typeof KeyIcon; body: React.ReactNode; code: string }> = [
    {
      title: "Make a key",
      icon: KeyIcon,
      body: (
        <>
          Sign in, then{" "}
          <IntentLink href="/settings?tab=api-keys" className="font-bold link">
            Settings, API keys
          </IntentLink>
          . Free, no card. It&rsquo;s shown once.
        </>
      ),
      code: "pt_live_…",
    },
    {
      title: "Call the API",
      icon: TerminalWindowIcon,
      body: "Send the key in a header, from your server: browsers on other sites can't call it, which keeps keys out of web pages. Every answer names its source, its date and the page it came from.",
      code: `curl -H "Authorization: Bearer YOUR_KEY" \\\n${API_BASE}/queue`,
    },
    {
      title: "Or connect an assistant",
      icon: PlugsConnectedIcon,
      body: "Add this address as a connector. It works without a key, and a key gives an assistant your own limits.",
      code: MCP_URL,
    },
  ];

  const faqs = [
    {
      q: "Is the immigration data API free?",
      a: `Yes. Every account gets the Plus plan's limits, free: ${plus.perMinute} calls a minute and ${formatInt(plus.perDay)} a day.`,
    },
    {
      q: "Do I need a key?",
      a: `For most calls, yes, and it's free from Settings. The case lookups and the health check need none, and neither does the MCP server${receiptLookupOpen() ? ", except to look up a receipt number" : ""}.`,
    },
    {
      q: "Can I look up a USCIS receipt number?",
      a: receiptLookupOpen()
        ? "Yes, with a key. POST /v1/uscis/receipt-status answers the last status we saw for one number. Send only your own, or one whose owner asked you to check it."
        : "Not one number at a time through the API. It answers USCIS figures by receipt block and month from the receipts we check. One receipt number can be looked up on this site's USCIS case status page.",
    },
    {
      q: "Can I use it in a product people pay for?",
      a: `Yes. The API terms allow commercial use. Credit "${OPEN_DATA_CREDIT}" where you show results, don't resell access to the API, and don't build a copy of the whole dataset.`,
    },
  ];

  return (
    <>
    <JsonLdScript schema={webApiSchema({ path: "/developers", name: "PERM Tracker immigration data API", description: DESCRIPTION })} />
    <JsonLdScript schema={getFAQPageSchema(faqs.map((f) => ({ question: f.q, answer: f.a })))} />
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
      <header className="pt-10 sm:pt-12">
        <PagePicture name="plug" />{" "}
        <h1 className={PAGE_TITLE}>Immigration data API</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-soft">
          {keepWhole("PERM, H-1B, USCIS, visa bulletin and court records as JSON. A key is free.")}
        </p>{" "}
        <NextTool href="/settings?tab=api-keys">Get a free key</NextTool>{" "}
        <p className="mt-3 text-base text-soft">
          For Claude, ChatGPT or Cursor, use the{" "}
          <IntentLink href="/developers/mcp" className="link inline-block py-2.5">
            Immigration MCP server
          </IntentLink>
          .
        </p>
      </header>
    </div>{" "}
    {/* One request and the answer it got: for a developer, the answer is the picture. */}
    <div className="mt-10 border-t-2 border-black">
      <StageBand
        measure="max-w-6xl px-4 sm:px-6"
        id="first-request"
        index={0}
        flip={false}
        ink={false}
        bleed={false}
        title="One request, the federal record"
        lead={
          <>
            <span className="max-sm:block">The employer lookup needs no key.</span>{" "}
            <span className="max-sm:mt-1 max-sm:block">Every answer names its source, the date its data reaches and the page it came from.</span>
          </>
        }
        picture={
          <CodeWindow
            command={SAMPLE_COMMAND}
            output={SAMPLE_ANSWER}
            label="The employer lookup asked about Google, and its answer: Google LLC, 1,617 published PERM cases, 1,608 certified, 15 waiting at DOL, and 66,768 H-1B applications, from DOL's files."
            caption={`Asked ${SAMPLE_ASKED}.`}
          />
        }
      />
    </div>{" "}
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      <ol className="mt-10 grid grid-cols-1 gap-6 [&>*]:min-w-0 lg:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.title} className="bg-tint p-5 border-3 shadow-hard border-border">
            <p className="flex items-center gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center border-input bg-primary font-mono text-base font-bold border">
                {i + 1}
              </span>{" "}
              <span className="font-heading text-xl font-bold">{keepWhole(s.title)}</span>{" "}
              <s.icon className="ml-auto size-10 shrink-0" weight="duotone" aria-hidden="true" />
            </p>{" "}
            <p className="mt-3 text-base leading-relaxed text-soft">{s.body}</p>{" "}
            <CodeBlock>{s.code}</CodeBlock>{" "}
          </li>
        ))}
      </ol>

      <OpenOnHash />
      <section className="mt-12" aria-labelledby="covers">
        <h2 id="covers" className={SECTION_TITLE}>
          What the API covers
        </h2>{" "}
        <ul className="mt-4 grid grid-cols-1 gap-6 [&>*]:min-w-0 sm:grid-cols-2 lg:grid-cols-3">
          {COVERS.map((c) => {
            const Icon = tagIcon(c.tag);
            return (
              <li key={c.title} className="flex flex-col bg-card p-5 border-3 shadow-hard border-border">
                <Icon className="size-10" weight="duotone" aria-hidden="true" />{" "}
                <h3 className="mt-3 font-heading text-xl font-bold">{keepWhole(c.title)}</h3>{" "}
                <p className="mt-2 text-base leading-relaxed text-soft">{keepWhole(c.says)}</p>{" "}
                <p className="mt-3 font-mono text-sm [overflow-wrap:anywhere]">GET /v1{c.call}</p>{" "}
                <a href={`#${foldId(c.tag)}`} className="link mt-auto inline-flex min-h-11 items-center gap-1.5 pt-2 font-bold">
                  {c.tag === "Employers, law firms and occupations" ? "Employer and wage" : c.tag} endpoints{" "}
                  <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
                </a>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="mt-12" aria-labelledby="limits">
        <h2 id="limits" className={SECTION_TITLE}>
          Plans
        </h2>{" "}
        <p className="mt-2 max-w-2xl bg-tint px-4 py-3 text-base border-2 border-border">
          Every account gets the Plus plan&rsquo;s limits, with exports, live DOL lookups and webhooks. It&rsquo;s free.
        </p>{" "}
        <ScrollBox cue label="Plans and their limits" className="mt-4 border-t-2 border-[var(--object-border)]">
          <table className="w-full text-left text-sm max-sm:[&_td]:px-2 max-sm:[&_th]:px-2 sm:min-w-[480px]">
            <thead className="bg-muted">
              <tr>
                <th scope="col" className="px-4 py-3 font-bold">Allowance{" "}</th>
                <th scope="col" className="px-4 py-3 font-bold">Free{" "}</th>
                <th scope="col" className="px-4 py-3 font-bold">Plus{" "}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(
                [
                  ["Calls a minute", free.perMinute, plus.perMinute],
                  ["Calls a day", free.perDay, plus.perDay],
                  ["Calls a month", free.perMonth, plus.perMonth],
                  ["Live keys", free.keys, plus.keys],
                  ["Sandbox keys", free.sandboxKeys, plus.sandboxKeys],
                  ["Rows in one export", free.exportRows, plus.exportRows],
                  ["Export rows a day", free.exportRowsPerDay, plus.exportRowsPerDay],
                  ["Live DOL lookups a day", free.liveLookupsPerDay, plus.liveLookupsPerDay],
                  ...(receiptLookupOpen() ? ([["USCIS receipt lookups a day", free.receiptLookupsPerDay, plus.receiptLookupsPerDay]] as const) : []),
                  ["Webhook endpoints", free.webhookEndpoints, plus.webhookEndpoints],
                  ["Watched cases and employers", free.webhookWatches, plus.webhookWatches],
                ] as const
              ).map(([label, f, p]) => (
                <tr key={label}>
                  <th scope="row" className="px-4 py-3 font-semibold">{label}{" "}</th>
                  <td className="px-4 py-3 font-mono tabular-nums">{f === 0 ? "None" : formatInt(f)}{" "}</td>
                  <td className="px-4 py-3 font-mono tabular-nums">{formatInt(p)}{" "}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollBox>{" "}
        <p className="mt-3 text-base text-soft">
          Calls are counted per account and reset at midnight UTC.
          {receiptLookupOpen() ? " All accounts together share a daily limit on receipt lookups too." : ""} Need more?{" "}
          <a href="mailto:support@permtracker.app?subject=API%20limits" className="font-bold link">
            Write to us
          </a>
          .
        </p>
      </section>

      <section className="mt-12" aria-labelledby="endpoints">
        <h2 id="endpoints" className={SECTION_TITLE}>
          Endpoints
        </h2>{" "}
        <p className="mt-2 text-base text-soft">
          All under <code className="font-mono">{API_BASE}</code>, and GET unless marked. The{" "}
          <a href={`${API_BASE}/openapi.json`} className="font-bold link">
            OpenAPI description
          </a>{" "}
          and the{" "}
          <a href={`${API_BASE}/postman.json`} className="font-bold link">
            Postman collection
          </a>{" "}
          have the same list for tools that read it.{" "}
          <Link href="/status" className="font-bold link">
            Site status
          </Link>{" "}
          says whether the site is running and when each source behind the answers was last read.
        </p>{" "}
        {TAGS.map((tag) => {
          const rows = ENDPOINTS.filter((e) => e.tag === tag.name);
          const Icon = tagIcon(tag.name);
          return (
            /* One row a family: icon, name and count, the whole row opening its endpoints (ChapterFold's own look). */
            <details key={tag.name} id={foldId(tag.name)} className="fold-live group mt-2 scroll-mt-28" suppressHydrationWarning>
              <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 bg-tint px-4 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                <Icon className="size-8 shrink-0" weight="duotone" aria-hidden="true" />{" "}
                <h3 className="min-w-0 flex-1 font-heading text-lg font-bold underline-offset-4 group-hover:underline">{keepWhole(tag.name)}</h3>{" "}
                <span className="shrink-0 text-sm text-soft">{`${rows.length} ${rows.length === 1 ? "endpoint" : "endpoints"}`}</span>{" "}
                <CaretDownIcon aria-hidden="true" weight="bold" className="size-5 shrink-0 fold-caret" />
              </summary>{" "}
              <div className="mt-4">
              <p className="max-w-3xl text-base leading-relaxed text-soft">{keepWhole(tag.description)}</p>{" "}
              <ScrollBox cue label={`${tag.name} endpoints`} className="mt-3 border-t-2 border-[var(--object-border)]">
                <table className="w-full text-left text-sm max-sm:block sm:min-w-[640px]">
                  <thead className="bg-muted max-sm:hidden">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-bold">Endpoint{" "}</th>
                      <th scope="col" className="px-4 py-3 font-bold">What it answers{" "}</th>
                      <th scope="col" className="px-4 py-3 font-bold">Example{" "}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border max-sm:block">
                    {rows.map((e) => (
                      <tr key={e.id} id={`op-${e.id}`} className="scroll-mt-28 align-top max-sm:block max-sm:py-3">
                        <td className="px-4 py-3 font-mono font-bold whitespace-nowrap max-sm:block max-sm:whitespace-normal max-sm:py-0">
                          {e.method && e.method !== "GET" ? `${e.method} ` : ""}
                          <span className="max-sm:break-all">{keepWhole(e.path)}</span>{" "}
                        </td>
                        <td className="px-4 py-3 leading-relaxed max-sm:block max-sm:py-2">
                          <span className="block font-bold">{keepWhole(e.summary)}</span>{" "}
                          <span className="mt-1 block">{keepWhole(e.description)}</span>{" "}
                          <span className="mt-1 block text-soft">
                            {e.keyless ? "No key." : e.scope ? `Needs the ${e.scope} scope.` : "Needs a key."}{" "}
                            {e.counted ? (e.countedAs ?? "Counted.") : "Not counted."}
                          </span>{" "}
                        </td>
                        {/* An example is an address to copy, so a form name in it (I-485) can't break at its hyphen, and a
                            non-breaking hyphen would break the copied address: one line in the table, and on a phone, where the
                            rows stack, it wraps with the name kept whole. */}
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-soft max-sm:block max-sm:whitespace-normal max-sm:py-0"><span className="max-sm:break-all">{keepWhole(e.example)}</span>{" "}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollBox>
              </div>{" "}
              <FoldClose />
            </details>
          );
        })}{" "}
        <details className="group/fold mt-4 bg-tint px-4 py-3 border-2 border-border">
          <summary className="cursor-pointer py-2.5 font-bold flex items-center gap-1.5">The shape of every answer{" "}<FoldCaret /></summary>
          <CodeBlock>{`{
  "data": { ... },
  "meta": {
    "source": "Who published the records",
    "asOf": "YYYY-MM-DD, the date the data is true for",
    "url": "The page on permtracker.app showing the same thing"
  }
}`}</CodeBlock>
          <p className="mt-3 text-sm leading-relaxed text-soft">
            Headers carry the limits: RateLimit-Remaining for the minute, X-Calls-Today and X-Calls-Month as used out of
            allowed.
          </p>{" "}
          <p className="mt-3 text-sm leading-relaxed text-soft">
            An answer from our public records also has an <code className="font-mono">ETag</code>. Send it back as{" "}
            <code className="font-mono">If-None-Match</code>, and if nothing has changed you get a 304 with no body, which
            isn&rsquo;t counted against your day or month.
          </p>
        </details>{" "}
      </section>

      <section className="mt-12" aria-labelledby="errors">
        <SectionFold foldOnWide headingClass="" headingId="errors" title="Errors" line={`${API_ERRORS.length} error codes, each with its status and what it means.`}>
        <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
          Every refusal is JSON with a stable code and a sentence saying what happened and what to do.
        </p>{" "}
        <More summary="The body, and a sample">
          <p>
            The body is an RFC 9457 problem document: <code className="font-mono">type</code>,{" "}
            <code className="font-mono">title</code>, <code className="font-mono">status</code>,{" "}
            <code className="font-mono">detail</code> and <code className="font-mono">code</code>. The{" "}
            <code className="font-mono">error</code> object that version 1.0 sent is still inside it, unchanged, so code
            written against either keeps working.
          </p>{" "}
          <p>
            Every answer to a call, and every refusal, carries an <code className="font-mono">X-Request-Id</code> header,
            and a refusal&rsquo;s body has the same id as <code className="font-mono">requestId</code>. It&rsquo;s a
            random number that says nothing about you or your question. Quote it when you write to support and we can
            find that call.
          </p>{" "}
          <p>
            An address under <code className="font-mono">/v1</code> that isn&rsquo;t an endpoint answers 404 with the
            code <code className="font-mono">unknown_endpoint</code>, and a real endpoint asked with the wrong method
            answers 405 with no body.
          </p>{" "}
        <CodeBlock>{`{
  "type": "https://permtracker.app/developers#error-rate-limited",
  "title": "Too many calls this minute",
  "status": 429,
  "detail": "The Free plan allows 10 calls a minute. Try again in 42 seconds.",
  "code": "rate_limited",
  "retryAfter": 42,
  "error": { "code": "rate_limited", "message": "...", "retryAfter": 42, "docs": "https://permtracker.app/developers" }
}`}</CodeBlock>
        </More>{" "}
        <ScrollBox cue label="Error codes" className="mt-4 border-t-2 border-[var(--object-border)]">
          <table className="w-full text-left text-sm max-sm:block sm:min-w-[640px]">
            <thead className="bg-muted max-sm:hidden">
              <tr>
                <th scope="col" className="px-4 py-3 font-bold">Status{" "}</th>
                <th scope="col" className="px-4 py-3 font-bold">Code{" "}</th>
                <th scope="col" className="px-4 py-3 font-bold">What it means{" "}</th>
              </tr>
            </thead>
            <tbody id="api-error-rows" className="divide-y divide-border max-sm:block">
              {API_ERRORS.map((e) => (
                <tr key={e.code} id={errorAnchor(e.code)} className="scroll-mt-28 align-top max-sm:flex max-sm:flex-wrap max-sm:items-baseline max-sm:py-2">
                  <td className="px-4 py-3 font-mono font-bold max-sm:px-2 max-sm:py-1">{e.status}{" "}</td>
                  <td className="px-4 py-3 font-mono max-sm:min-w-0 max-sm:px-2 max-sm:py-1"><span className="block min-w-[6rem] [overflow-wrap:anywhere]">{breakable(e.code)}</span>{" "}</td>
                  <td className="px-4 py-3 leading-relaxed max-sm:w-full max-sm:px-2 max-sm:py-1">
                    <span className="block font-bold">{keepWhole(e.title)}</span>{" "}
                    <span className="mt-1 block">{e.meaning}</span>{" "}
                    <span className="mt-1 block text-soft">{e.counted ? "Counted, because the lookup ran." : "Not counted."}</span>{" "}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollBox>{" "}
        <ListPages listId="api-error-rows" total={API_ERRORS.length} perPage={50} phonePerPage={8} paramKey="errors" noun="error codes" />
        </SectionFold>
      </section>

      <section className="mt-12" aria-labelledby="keys">
        <SectionFold foldOnWide headingClass="" headingId="keys" title="Scopes, lifetimes and rotation" line="A key does only what you allow, and lasts 30, 90 or 365 days.">
        <div className="flex items-start justify-between gap-6">
          <div className="min-w-0">
            <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
              Each key says what it may do. Give a script only what it needs. A call outside its scopes answers 403 and
              isn&rsquo;t counted. Writing to your cases is reserved for the firm tools and can&rsquo;t be granted yet.
            </p>
          </div>{" "}
          {/* A plug at its socket, decorative beside the section that describes keys. */}
          <BoldPicture name="plug" framed className="w-28 shrink-0 sm:w-40" />
        </div>{" "}
        <Pairs label="What each scope lets a key do" heads={["Scope", "It lets a key"]} rows={GRANTABLE_SCOPES.map((sc) => [sc, SCOPE_LABELS[sc]])} />{" "}
        <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3 [&>*]:min-w-0">
          <Stat icon={CalendarCheckIcon} figure="30, 90, 365" words="days a key can last, or until you revoke it" />{" "}
          <Stat icon={ArrowRightIcon} figure="24 hours" words="the old key keeps working after you rotate it" />{" "}
          <Stat icon={ProhibitIcon} figure="1 minute" words="for a revoked key to stop, usually at once" />
        </ul>{" "}
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-soft">
          GET <code className="font-mono">/v1/me</code> shows the key&rsquo;s scopes, its end and what&rsquo;s left today.
        </p>
        </SectionFold>
      </section>

      <section className="mt-12" aria-labelledby="sandbox">
        <h2 id="sandbox" className={SECTION_TITLE}>
          Sandbox keys
        </h2>{" "}
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
          A key that starts <code className="font-mono">pt_test_</code> answers every read and export from fixed sample
          data in the same shape as the real thing, and nothing it does is counted.
        </p>{" "}
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-soft">
          Use one for tests and CI. Its sample cases are{" "}
          {SANDBOX_CASE_NUMBERS.map((n, i) => (
            <span key={n}>
              {i > 0 ? ", " : ""}
              <code className="font-mono">{n}</code>
            </span>
          ))}
          : numbers DOL&rsquo;s numbering never issues, so none is a real person&rsquo;s case.
        </p>
      </section>

      <section className="mt-12" aria-labelledby="live">
        <h2 id="live" className={SECTION_TITLE}>
          Exports and live DOL lookups
        </h2>{" "}
        <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3 [&>*]:min-w-0">
          <Stat icon={DownloadSimpleIcon} figure={formatInt(plus.exportRows)} words="rows in one export on Plus" />{" "}
          <Stat icon={DatabaseIcon} figure={formatInt(plus.exportRowsPerDay)} words="export rows a day on Plus" />{" "}
          <Stat icon={BroadcastIcon} figure={formatInt(plus.liveLookupsPerDay)} words="live DOL lookups a day on Plus" />
        </ul>{" "}
        <CodeBlock>{`curl -H "Authorization: Bearer YOUR_KEY" \
"${API_BASE}/exports/cases?q=acme&state=CA&format=csv"`}</CodeBlock>{" "}
        <More summary="How exports and live lookups count">
          <p>
            <code className="font-mono">/v1/exports/cases</code> takes the case search&rsquo;s own parameters and returns
            the whole answer as JSON or CSV (cells a spreadsheet would run as a formula are written as text). When more
            matched, X-Export-Truncated says so.
          </p>{" "}
          <p>
            An export counts as one call, and its rows count toward the day&rsquo;s export rows;
            X-Export-Rows-Left-Today says what&rsquo;s left.
          </p>{" "}
          <p>
            Add <code className="font-mono">live=1</code> to a case lookup and a number our records don&rsquo;t hold yet
            is asked of DOL right now, then kept and followed. A case we hold answers from our record
            and costs nothing.
          </p>{" "}
          <p>
            Every account together gets {formatInt(API_LIVE_DAILY_CAP)} live lookups a day, so DOL never sees a spike
            from us. A refusal names the limit and when it resets.
          </p>
        </More>
      </section>

      <section className="mt-12" aria-labelledby="webhooks">
        <SectionFold foldOnWide headingClass="" headingId="webhooks" title="How webhooks work" line={`${WEBHOOK_EVENTS.length} events, each sent to your endpoint as a signed POST.`}>
        <ol className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3 [&>*]:min-w-0">
          <Stat icon={PaperPlaneTiltIcon} figure="1. Register" words="an https endpoint, in Settings or by the API" />{" "}
          <Stat icon={EyeIcon} figure="2. Watch" words="case numbers, employers, receipts or receipt blocks" />{" "}
          <Stat icon={SealCheckIcon} figure="3. Receive" words="a signed POST for each change" />
        </ol>{" "}
        <More summary="The calls, and receipt alerts">
          <p>
            Register with POST <code className="font-mono">/v1/webhooks</code>, choose its events, and watch case numbers
            or employers with POST <code className="font-mono">/v1/watches</code>. The same call asks for a USCIS receipt
            alert or a receipt block follow, sent to your account&apos;s own address and confirmed by email.
          </p>{" "}
          <p>
            Sending the same request twice doesn&apos;t make a second one. An endpoint&apos;s signing secret is shown only
            when it&apos;s made. If you&apos;ve lost it, POST{" "}
            <code className="font-mono">/v1/webhooks/&#123;id&#125;/rotate-secret</code> gives it a new one. The old one keeps
            signing beside it for 24 hours, so nothing is refused while you change it.
          </p>{" "}
          <p>Each delivery is a signed POST, the Standard Webhooks way, so any of its libraries can check it.</p>{" "}
          <p>
            POST <code className="font-mono">/v1/webhooks/&#123;id&#125;/test</code> sends your endpoint a test event, and GET{" "}
            <code className="font-mono">/v1/webhooks/&#123;id&#125;/deliveries</code> lists its last 30 days: what your server
            answered, how many tries each took and when the next is due. Any delivered or failed one can be sent again.
          </p>{" "}
          <p>
            The receipt alerts and block follows your account confirms can reach your endpoints too. Ask for{" "}
            <code className="font-mono">receipt.status_changed</code> or{" "}
            <code className="font-mono">receipt_block.updated</code>, and each one comes beside its email, with the
            receipt or the block and the news in words. It never carries an email address.
          </p>
        </More>{" "}
        <Pairs label="Webhook events" heads={["Event", "It's sent when"]} rows={WEBHOOK_EVENTS.map((ev) => [ev, WEBHOOK_EVENT_LABELS[ev]])} />{" "}
        <details className="group/fold mt-4 bg-tint px-4 py-3 border-2 border-border">
          <summary className="cursor-pointer py-2.5 font-bold flex items-center gap-1.5">A delivery, and how to check its signature{" "}<FoldCaret /></summary>
          <CodeBlock>{WEBHOOK_EXAMPLE}</CodeBlock>{" "}
          <p className="mt-3 text-sm leading-relaxed text-soft">
            The body&rsquo;s version is 2. Version 1 had no version field, and every field it sent is still there by
            the same name, so code written for it keeps working. The signature is HMAC-SHA256, keyed by your secret
            without its whsec_ prefix (base64-decoded), over the id, the timestamp and the raw body joined by dots. Refuse a timestamp more than five minutes off, and use the
            id to skip a delivery you&rsquo;ve already handled: it&rsquo;s the same on every retry.
          </p>{" "}
          <CodeBlock>{VERIFY_EXAMPLE}</CodeBlock>
        </details>{" "}
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-soft">
          Answer with any 2xx within 10 seconds.
        </p>{" "}
        <More summary="Retries and the delivery log">
          <p>
            Anything else, a redirect included, is retried after {RETRY_DELAYS_MS.slice(0, 6).map(wait).join(", ")} and
            at the 24-hour mark.
          </p>{" "}
          <p>
            After 24 hours the endpoint pauses, we email you once, and events from the last 30 days wait for you to resume
            it. The delivery log in Settings keeps 30 days, with a button to send any one again.
          </p>
        </More>
        </SectionFold>
      </section>

      <section className="mt-12" aria-labelledby="assistants">
        <h2 id="assistants" className={SECTION_TITLE}>
          AI assistants
        </h2>{" "}
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
          Claude, Cursor and other assistants can read the same records.{" "}
          <Link href="/developers/mcp" className="font-bold link">
            Set up the Immigration MCP server
          </Link>
          .
        </p>
      </section>

      <section className="mt-12" aria-labelledby="what-changed">
        <SectionFold foldOnWide headingClass="" headingId="what-changed" title="What changed" line={`Version ${API_VERSION} is the newest; inside version 1 things are only added.`}>
        <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
          The API is at version {API_VERSION}. Inside version 1 things are added and never taken away: an endpoint, a
          field or an error code that shipped keeps its name and its meaning. When we change or retire an endpoint in a way that could break your code, we aim to say so in the change list at least 90 days before.
        </p>{" "}
        <ol id="api-releases" className="mt-4 space-y-4">
          {API_CHANGES.slice(0, NEWEST_SHOWN).map((c) => (
            <Change key={c.version} change={c} />
          ))}
        </ol>{" "}
        {/* A wide screen shows all three; a phone, one release a page. */}
        <ListPages listId="api-releases" total={Math.min(API_CHANGES.length, NEWEST_SHOWN)} phonePerPage={1} paramKey="releases" noun="releases" />{" "}
        <ChapterFold summary="Earlier versions" hint={`${API_CHANGES.length - NEWEST_SHOWN} of them`} className="mt-4">
          <ol className="space-y-4">
            {API_CHANGES.slice(NEWEST_SHOWN).map((c) => (
              <Change key={c.version} change={c} />
            ))}
          </ol>
        </ChapterFold>
        </SectionFold>
      </section>

      <section className="mt-12" aria-labelledby="questions">
        <SectionFold foldOnWide headingClass="" headingId="questions" title="Questions" line={`${faqs.length} questions about the API, answered.`}>
        <FaqList items={faqs} />
        </SectionFold>
      </section>

      <section className="mt-12 border-3 shadow-hard p-5 sm:p-6 bg-card border-border">
        <h2 className={SECTION_TITLE}>The rules</h2>{" "}
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
          Use it under the{" "}
          <Link href="/api-terms" className="font-bold link">
            API terms
          </Link>
          . Credit &ldquo;{OPEN_DATA_CREDIT}&rdquo; where you show what it returns, keep your key out of
          public code, and don&rsquo;t use it to copy the whole compilation. The records come from government sources:{" "}
          {agencyNames()}. Reported timelines are people&rsquo;s own, and estimates are ours and say so.
        </p>
      </section>
    </div>
    </>
  );
}
