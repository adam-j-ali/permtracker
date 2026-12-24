/**
 * No server log line prints an email address, a person's or an employer's name, a case number or a receipt number: the
 * Convex and server logs are kept and read by whoever runs the site. A line names a row by its id instead. Every console
 * and logger call in convex/ and src/app/api is read here, so a new one fails; the logger blanks what gets past it.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createLogger } from "@convex/lib/logging";

const ROOTS = ["convex", "src/app/api"];
const METHODS = /^(?:log|debug|info|warn|error)$/;
const LOGGER = /^(?:console|loggers\.\w+|\w*[lL]og(?:ger)?)$/;

/** A value by one of these names is an address, a name or a number. */
const NAMES_SOMEONE =
  /^(?:e-?mails?|\w+Emails?|to|from|replyTo|fromHeader|recipients?|blocked|subject|(?:full|first|last|from|to|client|company|employer|firm|beneficiary|attorney|sender|display|road)Name|case_?[nN]umbers?|\w+CaseNumbers?|receipts?|(?:\w+)?[rR]eceipt_?[nN]umbers?|phone|authUrl)$/;
/** Whole rows and requests, which hold them. */
const HOLDS_ONE = /^(?:args|row|sub|user|profile|caseDoc|caseData|body|payload|params|sourceUser|targetUser|original|watch)$/;

/** Lines read and found to name nobody, by file and the line's own words. */
const READ: Record<string, string> = {
  "convex/newsletter.ts|issue built": "the weekly issue's own subject line",
  "src/app/api/chat/create-tools.ts|args": "chatDebug, silent unless it's switched on by hand",
};

/** The names of the values a call prints: `sub.caseNumber` is caseNumber, `rows.length` is length. */
function printed(call: ts.CallExpression): string[] {
  const out: string[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isPropertyAccessExpression(n)) out.push(n.name.text);
    else if (ts.isIdentifier(n)) out.push(n.text);
    else if (ts.isPropertyAssignment(n)) visit(n.initializer);
    else if (ts.isShorthandPropertyAssignment(n)) out.push(n.name.text);
    else if (ts.isConditionalExpression(n)) [n.whenTrue, n.whenFalse].forEach(visit);
    else if (ts.isPrefixUnaryExpression(n) && n.operator === ts.SyntaxKind.ExclamationToken) return;
    else if (ts.isCallExpression(n)) {
      if (ts.isPropertyAccessExpression(n.expression)) visit(n.expression.expression);
      // A rule asked about a whole row (`isShown(row)`) prints its answer, never the row.
      const asks = ts.isIdentifier(n.expression) && n.expression.text !== "String";
      n.arguments.filter((a) => !(asks && ts.isIdentifier(a) && HOLDS_ONE.test(a.text))).forEach(visit);
    } else ts.forEachChild(n, visit);
  };
  call.arguments.forEach(visit);
  return out;
}

function offending(file: string, source: string): string[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: string[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && METHODS.test(n.expression.name.text) && LOGGER.test(n.expression.expression.getText(sf))) {
      const bad = printed(n).filter((name) => NAMES_SOMEONE.test(name) || HOLDS_ONE.test(name));
      const text = n.getText(sf);
      const read = Object.keys(READ).some((k) => k.startsWith(`${file}|`) && text.includes(k.slice(file.length + 1)));
      if (bad.length > 0 && !read) out.push(`${file}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1} prints ${bad.join(", ")}`);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

const files = ROOTS.flatMap((root) =>
  readdirSync(join(process.cwd(), root), { recursive: true, encoding: "utf8" })
    .map((f) => `${root}/${f}`)
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.|__tests__|_generated|node_modules/.test(f)),
);

describe("the server's log lines", () => {
  it("name nobody", () => {
    expect(files.length).toBeGreaterThan(200);
    expect(files.flatMap((f) => offending(f, readFileSync(join(process.cwd(), f), "utf8")))).toEqual([]);
  });

  it("are caught in each shape one has been written in", () => {
    const caught = (line: string) => offending("convex/x.ts", line).length;
    for (const line of [
      "log.info('sent', { to: args.to });",
      "log.warn('refused', { email });",
      "console.warn(`Skipping ${email}`);",
      "log.error('failed', { resourceId: row.email });",
      "log.error('failed', {\n  caseNumber: sub.caseNumber,\n  error,\n});",
      "console.error('failed', String(user.email));",
      "reviewLog.info('kept', { who: a ? row.fullName : null });",
      "console.log('body', JSON.stringify(body));",
      "log.warn(`skipping ${blocked.join(', ')}`);",
    ]) {
      expect(caught(line), line).toBe(1);
    }
    for (const line of ["log.info('sent', { resourceId: row._id });", "log.info('kept', { hasEmail: !!row.email, count: emails.length });", "log.error('failed', { error: emailError.message });"]) {
      expect(caught(line), line).toBe(0);
    }
  });
});

describe("the logger", () => {
  afterEach(() => vi.restoreAllMocks());

  it("blanks an address, a case number and a receipt that an error's own text carries", () => {
    const out = vi.spyOn(console, "error").mockImplementation(() => {});
    createLogger("Email").error("send failed", { error: "Invalid to: pat@example.com, about G-100-26001-123456 and IOE0000000012", resourceId: "k17abc" });
    const line = String(out.mock.calls[0]![0]);
    expect(line).toContain("[Email] send failed");
    expect(line).toContain("k17abc");
    expect(line).not.toMatch(/pat@example\.com|G-100-26001-123456|IOE0000000012/);
  });
});
