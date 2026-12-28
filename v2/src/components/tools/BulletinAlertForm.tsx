"use client";

/**
 * Subscribe to one visa-bulletin series: an email when the cutoff for a
 * category x country moves in a new bulletin, on the chart picked (final action, or dates for filing).
 *
 * Same posture as QueueAlertForm: a plain fetch to the `.convex.site` twin,
 * double opt-in, the server's own reply rendered verbatim. The category and
 * country lists are the exact keys the archive stores - offering a series
 * the sweep cannot read would be a subscription that never fires.
 */

import { useId, useState } from "react";
import { isQueued, replyHeading } from "@/lib/alertReply";
import { cn } from "@/lib/utils";
import { AlertDone, AlertNote, EmailField, OptInBox, OptInFold } from "@/components/alerts/AlertParts";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SelectInput } from "@/components/forms/SelectInput";
import { BulletinPushAlert } from "@/components/tools/BulletinPushAlert";
import { BulletinTelegramAlert } from "@/components/tools/TelegramAlert";
import { formText } from "@/lib/forms/formText";
import { trackAlertSignup } from "@/lib/alertSignupEvent";
import { useAlertFormTelemetry } from "@/lib/funnelEvents";
import { convexSiteUrl } from "@/lib/convexSite";
import { type BulletinLine, usePickedLine } from "@/components/bulletin/PickedLine";
import { useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { FILING_CHART } from "@convex/lib/bulletinChartWords";
import { BULLETIN_DATE_OPEN } from "@convex/lib/bulletinDateOpen";
import {
  EMPLOYMENT_ALERT_CATEGORIES,
  FAMILY_ALERT_CATEGORIES,
  isAlertCategory,
  LINE_CATEGORY_SHORT,
  type AlertCategory,
} from "@convex/lib/bulletinLineNames";
import { longDate } from "@convex/lib/months";
import { PhoneFold, type ShutOn } from "@/components/ui/phone-fold";
import { DateInput } from "@/components/forms/DateInput";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";

/** Short enough to read whole in the closed box on a phone. */
const FAMILY_LABEL: Record<(typeof FAMILY_ALERT_CATEGORIES)[number], string> = {
  F1: "F1, citizen's unmarried child 21+",
  F2A: "F2A, resident's spouse or child",
  F2B: "F2B, resident's child 21+",
  F3: "F3, citizen's married child",
  F4: "F4, citizen's brother or sister",
};

const CATEGORIES = [
  ...EMPLOYMENT_ALERT_CATEGORIES.map((value) => ({ value, label: LINE_CATEGORY_SHORT[value] ?? value, group: "Employment" })),
  ...FAMILY_ALERT_CATEGORIES.map((value) => ({ value, label: FAMILY_LABEL[value], group: "Family" })),
];

const COUNTRIES = [
  { value: "worldwide", label: "All countries (worldwide)" },
  { value: "india", label: "India" },
  { value: "china", label: "China" },
  { value: "mexico", label: "Mexico" },
  { value: "philippines", label: "Philippines" },
] as const;

/** The bulletin's two charts. The value "final" is never sent: a row with no chart is final action. */
const CHARTS = [
  { value: "final", label: "Final action (approval)" },
  { value: FILING_CHART, label: "Dates for filing (sending your forms)" },
] as const;

type Country = (typeof COUNTRIES)[number]["value"];

const isCountry = (v: string | null): v is Country => COUNTRIES.some((c) => c.value === v);

/** What's being watched, in the short names, so the closed line stays within two lines on the narrowest phone. */
function watched(category: string, country: string, chart: string): string {
  const where = country === "worldwide" ? "All countries" : (COUNTRIES.find((c) => c.value === country)?.label ?? country);
  return `${LINE_CATEGORY_SHORT[category] ?? category}, ${where}, ${chart === FILING_CHART ? "Filing dates" : "Final action"}`;
}

/** The line and the date to watch: open, or shut behind a line that names them, on a phone or at every width. */
function Choices({ shutOn, picked, children }: { shutOn: ShutOn | null; picked: string; children: React.ReactNode }) {
  if (!shutOn) return <>{children}</>;
  return (
    <PhoneFold
      phoneOnly
      plain
      shutOn={shutOn}
      className="mt-3"
      title={
        <span className="min-w-0 flex-1 py-1">
          <span className="block font-bold">{keepWhole(picked)}</span>{" "}
          <span className="block text-sm leading-snug text-soft">Change the category, country or chart</span>
        </span>
      }
    >
      {children}
    </PhoneFold>
  );
}

export function BulletinAlertForm({
  source,
  line,
  initialCategory,
  initialCountry,
  priorityDate = null,
  headingLevel = "h2",
  bare = false,
  channels = false,
  short = false,
  extraOptIn,
}: {
  source: string;
  /**
   * One more opt-in, shown above the button with its own words (a certified case's "tell me when USCIS tracking
   * opens"). Ticked, the sign-up adds the news list, which is the consent its words state, and marks the source
   * so those sign-ups can be counted. The caller holds the tick, so its own button can set it.
   */
  extraOptIn?: {
    label: string;
    checked: boolean;
    onChange: (checked: boolean) => void;
    sourceSuffix: string;
    onSigned?: () => void;
  };
  /**
   * No frame and no heading of its own: the form sits under a section that already names it (the alerts page),
   * drawn like the month and wage-request boxes beside it.
   */
  bare?: boolean;
  /** The same news as a browser notification or a Telegram message, for the line picked in the form. */
  channels?: boolean;
  /** A closing box, under a page's answer: on a phone only the email and the button stand open, over what's picked. */
  short?: boolean;
  /** "h3" where the form sits under a section heading of its own (the alerts page). */
  headingLevel?: "h2" | "h3";
  /**
   * The line picked elsewhere on the page. The form opens on it and moves with each new pick there, so nobody signs up
   * for a line they didn't pick; the form's own boxes still change it.
   */
  line?: BulletinLine;
  initialCategory?: AlertCategory;
  initialCountry?: Country;
  /**
   * The reader's priority date, "YYYY-MM-DD", when a link carried it (the
   * certified PERM alert does: convex/lib/alertNextSteps.ts). Shown beside the
   * form so the cutoff in the alert can be read against it. Sent only while BULLETIN_DATE_OPEN is on, when the
   * reader sees it in a box of its own and can clear it.
   */
  priorityDate?: string | null;
}) {
  const { observe, onFocusCapture } = useAlertFormTelemetry("bulletin", source);
  const emailId = useId();
  const catId = useId();
  const countryId = useId();
  const chartId = useId();
  const ownId = useId();
  const newsId = useId();
  const extraId = useId();

  const [email, setEmail] = useState("");
  const [category, setCategory] = useState<string>(initialCategory ?? line?.category ?? "EB2");
  const [country, setCountry] = useState<string>(initialCountry ?? line?.country ?? "india");
  const [chart, setChart] = useState<string>("final");
  const [own, setOwn] = useState(priorityDate ?? line?.priorityDate ?? "");
  const [followed, setFollowed] = useState(line);
  /** The reader has picked a line in the page's own boxes, so the form names it and asks only for the email. */
  const [pickedOnPage, setPickedOnPage] = useState(false);
  if (line && (line.category !== followed?.category || line.country !== followed.country || line.priorityDate !== followed.priorityDate)) {
    setFollowed(line);
    if (line.category !== followed?.category || line.country !== followed.country) setPickedOnPage(true);
    setCategory(line.category);
    setCountry(line.country);
    if (line.priorityDate) setOwn(line.priorityDate);
  }
  const priorityLabel = BULLETIN_DATE_OPEN ? null : longDate(priorityDate);
  const [news, setNews] = useState(false);
  const [newsletter, setNewsletter] = useState(false);
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [message, setMessage] = useState("");
  const [queued, setQueued] = useState(false);

  const endpoint = convexSiteUrl("/bulletin-alert/subscribe");
  if (!endpoint) return null;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status === "sending") return;
    // The box itself, not only React's copy: an autofilled address can skip the
    // event React listens for (formText).
    const address = formText(e.currentTarget, "email", email).trim();
    setEmail(address);
    setStatus("sending");
    try {
      const res = await fetch(endpoint!, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: address,
          category,
          country,
          chart: chart === FILING_CHART ? FILING_CHART : undefined,
          priorityDate: (BULLETIN_DATE_OPEN && own) || undefined,
          source: extraOptIn?.checked ? `${source}${extraOptIn.sourceSuffix}` : source,
          news: news || extraOptIn?.checked || undefined,
          newsletter: newsletter || undefined,
        }),
      });
      const body = (await res.json().catch(() => null)) as
        | { ok?: boolean; message?: string }
        | null;
      setMessage(body?.message ? String(body.message) : "Something went wrong. Try again in a moment.");
      setQueued(isQueued(body));
      setStatus(res.ok ? "done" : "error");
      trackAlertSignup("bulletin", res.ok ? "accepted" : "refused", { source, status: res.status });
      if (res.ok && extraOptIn?.checked) extraOptIn.onSigned?.();
    } catch {
      trackAlertSignup("bulletin", "error", { source });
      setMessage("Couldn't reach the server. Try again in a moment.");
      setStatus("error");
    }
  }

  if (status === "done") {
    return (
      <div className={bare ? undefined : "object p-5 sm:p-6"}>
        <p className="font-heading text-xl font-bold">{replyHeading(queued)}</p>{" "}
        <AlertDone message={message} queued={queued} email={email} className="mt-2" />{" "}
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          Once confirmed, you&apos;ll hear from us when a new bulletin moves your cutoff, and not otherwise.
        </p>
      </div>
    );
  }

  const Heading = headingLevel;
  const form = (
    <form
      method="post"
      ref={observe}
      onFocusCapture={onFocusCapture}
      onSubmit={handleSubmit}
      className={cn(!bare && "object p-5 sm:p-6", "print:hidden")}
    >
      {bare ? null : <Heading className="font-heading text-xl font-bold">Email me when my cutoff moves</Heading>}{" "}
      <p className={cn("max-w-2xl text-base leading-relaxed text-soft", !bare && "mt-2")}>
        <KeepWhole>
          {"When a new bulletin changes the cutoff for your category and country, one email with the change and " +
            "which chart USCIS accepts for an I-485. Nothing in the months it doesn't move."}
        </KeepWhole>
      </p>{" "}
      {priorityLabel ? (
        <p className="mt-3 max-w-2xl text-base leading-relaxed">
          Your priority date is <strong>{priorityLabel}</strong><KeepWhole>{". Pick the category on your I-140 and your country of birth, and set each cutoff we send against that date."}</KeepWhole>
        </p>
      ) : null}
      <Choices
        shutOn={pickedOnPage ? "both" : short ? "phone" : null}
        picked={watched(category, country, chart)}
      >
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
          <div>
            <Label htmlFor={catId}>Category</Label>{" "}
            <SelectInput
              id={catId}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              options={CATEGORIES}
              className="mt-2 h-12"
            />
          </div>{" "}
          <div>
            <Label htmlFor={countryId}>Country of birth</Label>{" "}
            <SelectInput
              id={countryId}
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              options={COUNTRIES.map((c) => ({ value: c.value, label: c.label }))}
              className="mt-2 h-12"
            />
          </div>{" "}
          <div>
            <Label htmlFor={chartId}>Chart</Label>{" "}
            <SelectInput
              id={chartId}
              value={chart}
              onChange={(e) => setChart(e.target.value)}
              options={CHARTS.map((c) => ({ value: c.value, label: c.label }))}
              className="mt-2 h-12"
            />
          </div>{" "}
          {BULLETIN_DATE_OPEN ? (
            <div>
              <Label htmlFor={ownId}>Your priority date (optional)</Label>{" "}
              <DateInput
                id={ownId}
                value={own}
                onChange={(e) => setOwn(e.target.value)}
                aria-describedby={`${ownId}-why`}
                className="mt-2 h-12"
              />{" "}
              <p id={`${ownId}-why`} className="mt-1.5 text-sm text-muted-foreground">
                The email then says whether your date is current.
              </p>
            </div>
          ) : null}
        </div>
      </Choices>{" "}
      <div className="mt-4">
        <div>
          <Label htmlFor={emailId}>Email</Label>{" "}
          <EmailField id={emailId} value={email} onChange={setEmail} invalid={status === "error"} className="mt-2" />
        </div>
      </div>{" "}
      {extraOptIn ? (
        <OptInBox
          id={extraId}
          kind="news"
          label={extraOptIn.label}
          checked={extraOptIn.checked}
          onChange={extraOptIn.onChange}
          className="mt-3"
        />
      ) : null}{" "}
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="submit" size="lg" loading={status === "sending"} data-ph-capture-attribute-cta="bulletin-alert">
          Email me when it moves
        </Button>{" "}
        {status === "error" && message ? (
          <p className="text-sm font-semibold text-data-warn-ink" role="alert">
            {message}
          </p>
        ) : (
          <AlertNote />
        )}
      </div>{" "}
      <OptInFold
        id={newsId}
        news={news}
        newsletter={newsletter}
        onNews={setNews}
        onNewsletter={setNewsletter}
        className="mt-1"
      />
    </form>
  );
  // The browser notification and the Telegram message follow final action alone, so they're offered only for it.
  if (!channels || chart === FILING_CHART) return form;
  return (
    <>
      {form}{" "}
      {/* Keyed by the line, so picking another never shows the last one's "on". */}
      <BulletinPushAlert key={`push-${category}-${country}`} category={category} country={country} className="mt-4" />{" "}
      <BulletinTelegramAlert key={`telegram-${category}-${country}`} category={category} country={country} />
    </>
  );
}

/** The form on the line the page's own boxes hold (PickedLineProvider). */
export function PickedLineAlertForm({ source, channels }: { source: string; channels?: boolean }) {
  return <BulletinAlertForm source={source} channels={channels} line={usePickedLine()} />;
}

/**
 * The form with its choices read from the address, over the page's own pick: `category`, `country` and
 * `pd` (a priority date to show beside it). Values outside the form's own
 * lists are ignored. Render it inside a `SearchParamsBoundary`, so the
 * prerendered page holds the form as it looks with no parameters.
 */
export function BulletinAlertFormFromUrl({ source, channels }: { source: string; channels?: boolean }) {
  const params = useUrlSearchParams();
  const category = params.get("category");
  const country = params.get("country");
  const pd = params.get("pd");
  return (
    <BulletinAlertForm
      source={source}
      line={usePickedLine()}
      channels={channels}
      initialCategory={isAlertCategory(category) ? category : undefined}
      initialCountry={isCountry(country) ? country : undefined}
      priorityDate={pd && /^\d{4}-\d{2}-\d{2}$/.test(pd) ? pd : null}
    />
  );
}
