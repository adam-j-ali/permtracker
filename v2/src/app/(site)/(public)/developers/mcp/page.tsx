/**
 * The MCP server: the same records as the API, as tools an AI assistant calls.
 *
 * The address, the tools and the limits are read from the modules the server runs on (src/lib/api/openapi.ts,
 * mcpTools.ts, mcp.ts and convex/lib/apiPlans.ts), so this page can't describe a tool or a limit that isn't there.
 */

import { Fragment } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowSquareOutIcon } from "@phosphor-icons/react/ssr";

import { buttonVariants } from "@/components/ui/button";
import { IntentLink } from "@/components/ui/intent-link";

import { API_PLANS } from "@convex/lib/apiPlans";
import { ANONYMOUS_PER_MINUTE } from "@/lib/api/mcp";
import { RETIRED_TOOLS } from "@/lib/api/mcpTools";
import { MCP_TOOLS, MCP_URL } from "@/lib/api/openapi";
import { receiptLookupOpen } from "@/lib/api/receiptLookupOpen";
import { CodeBlock } from "@/components/developers/CodeBlock";
import { tagIcon } from "@/components/developers/tagIcon";
import { webApiSchema } from "@/components/developers/webApiSchema";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { NextTool } from "@/components/tools/NextTool";
import { FoldCaret } from "@/components/data/Fold";
import { keepWhole } from "@/components/ui/keep-whole";
import { ListPages } from "@/components/ui/list-pages";
import { PagePicture } from "@/components/ui/page-picture";
import { formatInt } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { SITE_URL } from "@/lib/constants/site";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";

const TITLE = "Immigration MCP Server for Claude and Cursor";
const DESCRIPTION =
  "An MCP server for US immigration data: PERM, prevailing wage, H-1B, USCIS and visa bulletin records as tools for Claude, ChatGPT and Cursor. No key needed.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: "/developers/mcp" },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: "/developers/mcp" },
  },
  "developers-mcp");

export const dynamic = "force-static";

interface ConnectGuide {
  name: string;
  where: string;
  /** The app's own page for PERM Tracker, where the app lists us: the first thing to open. */
  listing?: { href: string; label: string };
  steps: string[];
  /** The second way in, by address: closed under the steps, where the app has a page for us. */
  byAddress?: string;
  paste: string;
  key: string;
  docs: string;
}

/** How each app connects, in the words of that app's own current instructions (linked under each). */
const CONNECT_GUIDES: ConnectGuide[] = [
  {
    name: "Claude",
    where: "PERM Tracker is in Claude's own directory, for the web, the desktop app and the phone app.",
    listing: { href: "https://claude.ai/directory/permtracker", label: "Open PERM Tracker in Claude" },
    steps: [
      "Press the button, then choose Connect to Claude, or Add, whichever the page shows.",
      "If Claude asks you to sign in to PERM Tracker, sign in and press Allow.",
      "In a chat, turn PERM Tracker on and ask.",
    ],
    byAddress:
      "Open claude.ai/customize/connectors, choose Add, then Add custom connector, and paste this address. The free plan allows one connector added this way.",
    paste: MCP_URL,
    key: "Open Request headers (they may be under Advanced), pick authorization, and enter Bearer, a space, then your key. If your screen asks for an API key instead, send the key as Authorization: Bearer and enter the key alone.",
    docs: "https://claude.com/docs/connectors/getting-started",
  },
  {
    name: "Claude Code",
    where: "In your terminal.",
    steps: [
      "Run this command.",
      "Start Claude Code and type /mcp to see that permtracker is connected.",
      "To use your own account, pick permtracker there, sign in, and press Allow.",
    ],
    paste: `claude mcp add --transport http permtracker ${MCP_URL}`,
    key: `Add --header "Authorization: Bearer YOUR_KEY" to the end of that command.`,
    docs: "https://code.claude.com/docs/en/mcp",
  },
  {
    name: "Claude Code plugin",
    where: "The same tools, with commands for the common questions.",
    steps: [
      "Run these two commands in your terminal, then start Claude Code.",
      "Type `/permtracker:when 2026-02-15` to see when a PERM case filed that day is likely to be decided. The others are case, bulletin, times, employer and deadline.",
    ],
    paste: `claude plugin marketplace add ${SITE_URL}/claude/marketplace.json
claude plugin install permtracker@permtracker`,
    key: `In Claude Code, type /plugin configure permtracker@permtracker and paste it.`,
    docs: "https://code.claude.com/docs/en/plugins/install",
  },
  {
    name: "ChatGPT",
    where: "On the web. A work account may need your admin to allow it.",
    steps: [
      "Open chatgpt.com/plugins and choose the plus button, then Add custom MCP server.",
      "Type PERM Tracker as the name and paste the address below as the server URL.",
      "Choose OAuth to sign in with your PERM Tracker account, or no sign-in to go without one. Read the warning, and agree.",
      "Choose Create as a plugin. In a new chat, type @ and pick PERM Tracker.",
    ],
    paste: MCP_URL,
    key: "ChatGPT has no place to enter one. Sign in instead, or it uses the shared limit.",
    docs: "https://developers.openai.com/plugins/deploy/connect-chatgpt",
  },
  {
    name: "Cursor",
    where: "In the editor.",
    steps: ["Open the Customize page, or the file ~/.cursor/mcp.json.", "Add this, save, and check that permtracker is listed."],
    paste: `{
  "mcpServers": {
    "permtracker": {
      "url": "${MCP_URL}"
    }
  }
}`,
    key: `Add "headers": { "Authorization": "Bearer YOUR_KEY" } beside the url.`,
    docs: "https://cursor.com/docs/mcp",
  },
  {
    name: "VS Code",
    where: "In the editor, with GitHub Copilot.",
    steps: [
      "Open the Command Palette, run Chat: Open Customizations and pick MCP Servers.",
      "Choose Add Server, then HTTP, and paste the address below.",
      "Type permtracker as the server ID, then choose Global and Copilot Global.",
    ],
    paste: MCP_URL,
    key: "VS Code has no box for one in these steps, so it uses the shared limit.",
    docs: "https://code.visualstudio.com/docs/agent-customization/mcp-servers",
  },
];

/** What to paste, and where a key goes. */
function PasteAndKey({ guide }: { guide: ConnectGuide }) {
  return (
    <>
      <CodeBlock>{guide.paste}</CodeBlock>{" "}
      <p className="mt-2 text-base leading-relaxed text-soft">
        <strong className="font-bold text-foreground">With a key:</strong> {keepWhole(guide.key)}
      </p>
    </>
  );
}

export default function McpServerPage() {
  const plan = API_PLANS.plus;
  const receiptNote = receiptLookupOpen() ? ", except to look up a receipt number" : "";
  const faqs = [
    { q: "Do I need a key?", a: "No. Looking up a USCIS receipt needs your account, though: sign in from the app and press Allow, or use a free key. Either one also gives your assistant its own limits instead of the shared one." },
    { q: "Is it free?", a: "Yes, with and without a key." },
    { q: "Can it change anything?", a: "No. Every tool only reads public records and USCIS receipt statuses, never your saved cases." },
    { q: "How do I disconnect an app?", a: "Open Settings, then API keys, and remove it under Connected apps." },
    { q: "Which assistants work?", a: "Claude on the web, desktop and phone, Claude Code, ChatGPT, Cursor and VS Code are shown here. Any assistant that connects to a remote MCP server over HTTP can use the same address." },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      <JsonLdScript schema={webApiSchema({ path: "/developers/mcp", name: "PERM Tracker immigration MCP server", description: DESCRIPTION })} />
      <JsonLdScript schema={getFAQPageSchema(faqs.map((f) => ({ question: f.q, answer: f.a })))} />
      <header className="pt-10 sm:pt-12">
        <PagePicture name="plug" />{" "}
        <h1 className={PAGE_TITLE}>Immigration MCP server</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-soft">
          {keepWhole(`PERM, H-1B, USCIS and visa bulletin records as tools for your AI assistant. No key needed${receiptNote}.`)}
        </p>{" "}
        <div className="max-w-xl" data-answer>
          <CodeBlock>{MCP_URL}</CodeBlock>
        </div>{" "}
        <p className="mt-3 text-base text-soft">
          Building software instead? Use the{" "}
          <IntentLink href="/developers" className="link inline-block py-2.5">
            Immigration data API
          </IntentLink>
          .
        </p>
      </header>

      <section className="mt-12" aria-labelledby="connect">
        <h2 id="connect" className={SECTION_TITLE}>
          Connect it
        </h2>{" "}
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
          Pick the app you use. No key is needed. In Claude, Claude Code and ChatGPT you can sign in with your PERM Tracker
          account, with no key to copy. If you have a key, each card says where it goes, and{" "}
          <Link href="/settings?tab=api-keys" className="link">
            you can make a free key in Settings
          </Link>
          .
        </p>{" "}
        <div className="mt-4 grid grid-cols-1 gap-4 [&>*]:min-w-0 lg:grid-cols-2">
          {CONNECT_GUIDES.map((g) => (
            <div key={g.name} className="border-2 border-border bg-tint px-4 py-3">
              <h3 className="font-heading text-lg font-bold">{g.name}</h3>{" "}
              <p className="mt-1 text-base leading-relaxed text-soft">{keepWhole(g.where)}</p>{" "}
              {g.listing ? (
                <a href={g.listing.href} target="_blank" rel="noopener noreferrer" className={buttonVariants({ className: "mt-3" })}>
                  {g.listing.label} <ArrowSquareOutIcon aria-hidden="true" />
                </a>
              ) : null}{" "}
              <ol className="mt-3 list-decimal space-y-2 pl-6 text-base leading-relaxed">
                {g.steps.map((step) => (
                  <li key={step}>
                    {/* Backticks mark what the reader types, so it prints as code. */}
                    {step.split("`").map((part, i) => (i % 2 ? <code key={part} className="font-mono text-sm">{part}</code> : <Fragment key={part}>{keepWhole(part)}</Fragment>))}
                  </li>
                ))}
              </ol>{" "}
              {g.byAddress ? (
                <details className="group/fold mt-2">
                  <summary className="link inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-base font-bold [&::-webkit-details-marker]:hidden">
                    Add by address, or with a key <FoldCaret />
                  </summary>{" "}
                  <p className="text-base leading-relaxed text-soft">{keepWhole(g.byAddress)}</p>{" "}
                  <PasteAndKey guide={g} />
                </details>
              ) : (
                <PasteAndKey guide={g} />
              )}{" "}
              <p>
                <a href={g.docs} target="_blank" rel="noopener noreferrer" className="link inline-flex min-h-11 items-center text-base">
                  Official instructions for {g.name}
                </a>
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-12" aria-labelledby="try">
        <h2 id="try" className={SECTION_TITLE}>
          Three questions to try
        </h2>{" "}
        <ul className="mt-4 grid grid-cols-1 gap-3 [&>*]:min-w-0 lg:grid-cols-3">
          {["Where does the EB-2 India priority date stand?", "Which month is DOL deciding PERM cases from?", "What is Google's PERM record?"].map((q) => (
            <li key={q} className="border-2 border-border bg-tint px-4 py-3 font-heading text-lg font-bold">
              {keepWhole(q)}
            </li>
          ))}
        </ul>{" "}
        {/* What the visa bulletin tool answered, asked on the day shown. */}
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-soft">
          {keepWhole(
            "Asked the first one on December 25, 2026, the server answered from the State Department's January 2027 visa bulletin: the EB-2 final action date for India is March 1, 2014.",
          )}
        </p>
      </section>

      <section className="mt-12" aria-labelledby="tools">
        <h2 id="tools" className={SECTION_TITLE}>
          The tools
        </h2>{" "}
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
          {MCP_TOOLS.length} read-only tools over the Model Context Protocol, covering every read endpoint of the API.
          Each calls the same code as its endpoints, so an assistant and the API can&rsquo;t disagree.
        </p>{" "}
        <ul id="mcp-tools" className="mt-4 grid scroll-mt-24 grid-cols-1 gap-3 [&>*]:min-w-0 sm:grid-cols-2 lg:grid-cols-3">
          {MCP_TOOLS.map((t) => {
            const Icon = tagIcon(t.name.replaceAll("_", " "));
            return (
              <li key={t.name} className="border-2 border-border bg-tint px-4 py-3">
                <p className="flex items-center gap-3">
                  <Icon className="size-8 shrink-0" weight="duotone" aria-hidden="true" />{" "}
                  <span className="min-w-0">
                    <span className="block text-base font-bold leading-snug">{keepWhole(t.title)}</span>{" "}
                    <span className="block break-all font-mono text-sm text-soft">{t.name}</span>
                  </span>
                </p>{" "}
                <details className="group/fold">
                  <summary className="link inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-bold [&::-webkit-details-marker]:hidden">
                    What you can ask <FoldCaret />
                  </summary>{" "}
                  <p className="text-sm leading-relaxed text-soft">{keepWhole(t.summary)}</p>
                </details>
              </li>
            );
          })}
        </ul>{" "}
        <ListPages listId="mcp-tools" total={MCP_TOOLS.length} perPage={MCP_TOOLS.length} phonePerPage={6} paramKey="tools" noun="tools" />{" "}
        <details className="group/fold mt-4 bg-tint px-4 py-3 border-2 border-border">
          <summary className="cursor-pointer py-2.5 font-bold flex items-center gap-1.5">Older tool names{" "}<FoldCaret /></summary>
          <p className="mt-3 text-sm leading-relaxed text-soft">
            Tools that answer the same kind of question were joined in version 1.12, so an assistant reads a shorter list.
            A call under an old name is still answered. The list an assistant sees shows the new names only.
          </p>{" "}
          <ul className="mt-3 space-y-1 text-sm">
            {Object.entries(RETIRED_TOOLS).map(([old, now]) => (
              <li key={old}>
                <code className="font-mono font-bold">{old}</code> is now <code className="font-mono">{now}</code>{" "}
              </li>
            ))}
          </ul>
        </details>
      </section>

      <section className="mt-12" aria-labelledby="limits">
        <h2 id="limits" className={SECTION_TITLE}>
          Limits
        </h2>{" "}
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
          Without a key, every caller shares one limit of {formatInt(ANONYMOUS_PER_MINUTE)} tool calls a minute. With a key,
          your account&rsquo;s own limits apply: {plan.perMinute} calls a minute and {formatInt(plan.perDay)} a day. Use it
          under the{" "}
          <Link href="/api-terms" className="link">
            API terms
          </Link>
          .
        </p>{" "}
        <NextTool href="/settings?tab=api-keys">Get a free key</NextTool>
      </section>

      <section className="mt-12" aria-labelledby="questions">
        <h2 id="questions" className={SECTION_TITLE}>
          Questions
        </h2>{" "}
        <FaqList items={faqs} />
      </section>
    </div>
  );
}
