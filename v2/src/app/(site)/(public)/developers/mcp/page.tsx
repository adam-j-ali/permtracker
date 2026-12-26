/**
 * The MCP server: the same records as the API, as tools an AI assistant calls.
 *
 * The address, the tools and the limits are read from the modules the server runs on (src/lib/api/openapi.ts,
 * mcpTools.ts, mcp.ts and convex/lib/apiPlans.ts), so this page can't describe a tool or a limit that isn't there.
 */

import type { Metadata } from "next";
import Link from "next/link";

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
import { FoldCaret } from "@/components/data/Fold";
import { keepWhole } from "@/components/ui/keep-whole";
import { ListPages } from "@/components/ui/list-pages";
import { PagePicture } from "@/components/ui/page-picture";
import { formatInt } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";

const TITLE = "Immigration MCP Server for Claude and Cursor";
const DESCRIPTION =
  "An MCP server for US immigration data: PERM, prevailing wage, H-1B, USCIS and visa bulletin records as tools for Claude and Cursor. No key needed.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: "/developers/mcp" },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: "/developers/mcp" },
  },
  "developers-mcp");

export const dynamic = "force-static";

export default function McpServerPage() {
  const plan = API_PLANS.plus;
  const receiptNote = receiptLookupOpen() ? ", except to look up a receipt number" : "";
  const faqs = [
    { q: "Do I need a key?", a: `No${receiptNote}. A free key gives your assistant its own limits instead of the shared one.` },
    { q: "Is it free?", a: "Yes, with and without a key." },
    { q: "Can it change anything?", a: "No. Every tool only reads." },
    { q: "Which assistants work?", a: "Claude, Claude Code and Cursor are shown here. Any assistant that connects to a remote MCP server over HTTP can use the same address." },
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
          <Link href="/developers" className="link inline-block py-2.5">
            Immigration data API
          </Link>
          .
        </p>
      </header>

      <section className="mt-12" aria-labelledby="connect">
        <h2 id="connect" className={SECTION_TITLE}>
          Connect it
        </h2>{" "}
        <div className="mt-4 grid grid-cols-1 gap-6 [&>*]:min-w-0 lg:grid-cols-3">
          <div>
            <h3 className="font-heading text-lg font-bold">Claude</h3>{" "}
            <p className="mt-1 text-base leading-relaxed text-soft">Add a custom connector with this address.</p>
            <CodeBlock>{MCP_URL}</CodeBlock>
          </div>{" "}
          <div>
            <h3 className="font-heading text-lg font-bold">Claude Code</h3>{" "}
            <p className="mt-1 text-base leading-relaxed text-soft">The header is optional{receiptNote}.</p>
            <CodeBlock>{`claude mcp add --transport http permtracker \\\n${MCP_URL} \\\n--header "Authorization: Bearer YOUR_KEY"`}</CodeBlock>
          </div>{" "}
          <div>
            <h3 className="font-heading text-lg font-bold">Cursor</h3>{" "}
            <p className="mt-1 text-base leading-relaxed text-soft">In mcp.json.</p>
            <CodeBlock>{`{
  "mcpServers": {
    "permtracker": {
      "url": "${MCP_URL}",
      "headers": {
        "Authorization": "Bearer YOUR_KEY"
      }
    }
  }
}`}</CodeBlock>
          </div>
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
                    What it answers <FoldCaret />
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
        </p>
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
