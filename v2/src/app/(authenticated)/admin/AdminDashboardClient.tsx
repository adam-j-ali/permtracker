"use client";

import { useState, useCallback, type ComponentProps } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { useAdminAuth } from "@/lib/admin/adminAuth";
import { ShieldIcon, WarningCircleIcon as AlertCircle } from "@phosphor-icons/react";
import { AnalyticsPanel } from "@/components/admin/analytics/AnalyticsPanel";
import type { GoogleSearch } from "@/lib/admin/googleSearch";
import type { GoogleDay } from "@/lib/db/googleDays";
import { UsersTable } from "@/components/admin/UsersTable";
import { useListSize } from "@/components/ui/pagination";
import { ActivityPanel, DigestPanel, SubscriptionsPanel } from "@/components/admin/SignalsPanel";
import { BudgetPools, DeliveryPanel } from "@/components/admin/DeliveryPanel";
import { AdminTabs, ScrollToSection } from "@/components/admin/AdminTabs";
import { UnsavedEdits } from "@/components/cases/detail/UnsavedEdits";
import { FoldCaret } from "@/components/data/Fold";
import { ScorecardPanel } from "@/components/admin/ScorecardPanel";
import { FigureScoresPanel } from "@/components/admin/FigureScoresPanel";
import { DevelopersPanel } from "@/components/admin/DevelopersPanel";
import { MonitorPanel } from "@/components/admin/MonitorPanel";
import { AlertRoutesPanel } from "@/components/admin/AlertRoutesPanel";
import { FirmClaimsPanel } from "@/components/admin/FirmClaimsPanel";
import { AlertRatingsPanel } from "@/components/admin/AlertRatingsPanel";
import { ReviewsPanel } from "@/components/admin/ReviewsPanel";
import { TimelinesPanel, timelinesWaiting } from "@/components/admin/TimelinesPanel";
import { ConsularReportsPanel } from "@/components/admin/ConsularReportsPanel";
import { SupportInboxPanel } from "@/components/admin/SupportInboxPanel";
import { TelegramPanel } from "@/components/admin/TelegramPanel";
import { ChatToolsPanel } from "@/components/admin/ChatToolsPanel";
import { QuizResultsPanel } from "@/components/admin/QuizResultsPanel";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useDebounce } from "@/hooks/useDebounce";
import { easternDay, MS_PER_DAY } from "@/lib/time";
import { APP_PAGE_TITLE } from "@/lib/pageTitle";

/** Mounted only while its tab is open, so the daily rows are asked for only then. */
function AnalyticsTab({ skip, ...props }: Omit<ComponentProps<typeof AnalyticsPanel>, "growth"> & { skip: boolean }) {
  const growth = useQuery(api.growth.forAdmin, skip ? "skip" : {});
  return <AnalyticsPanel growth={growth} {...props} />;
}

export default function AdminDashboardClient({
  dolMonth = null,
  uscisCalls = false,
  google = [],
  googleSearch = null,
}: {
  dolMonth?: string | null;
  uscisCalls?: boolean;
  google?: GoogleDay[];
  /** Google's searches by our name, with the AI answers check and the linking sites. */
  googleSearch?: GoogleSearch | null;
}) {
  const { isAdmin, isLoading: authLoading, isSigningOut } = useAdminAuth();

  // Server-side pagination state
  const [page, setPage] = useState(0);
  // The users table's page: 25 rows on a wide screen, 10 on a phone, until the reader picks.
  const usersPer = useListSize();
  const [sortField, setSortField] = useState<string>("lastActivity");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 300);
  const skip = isSigningOut || authLoading || !isAdmin;
  const signals = useQuery(api.adminSignals.getSignals, skip ? "skip" : {});
  const delivery = useQuery(api.adminDelivery.getDelivery, skip ? "skip" : {});
  const firmClaims = useQuery(api.firmClaims.listForAdmin, skip ? "skip" : {});
  const reviews = useQuery(api.siteReviews.listForAdmin, skip ? "skip" : {});
  const timelines = useQuery(api.communityTimelines.listForAdmin, skip ? "skip" : {});
  const alertRatings = useQuery(api.alertRatings.forAdmin, skip ? "skip" : {});
  const consularReports = useQuery(api.consularReports.listForAdmin, skip ? "skip" : {});
  const inboxFilter = useQuery(api.inboundFilter.forAdmin, skip ? "skip" : {});
  const telegram = useQuery(api.adminTelegram.getTelegram, skip ? "skip" : {});
  // The last 30 Eastern days of the quiz's and the assistant's counts, today included, fixed for the page's life so the query holds still.
  const [quizSince] = useState(() => easternDay(Date.now() - 29 * MS_PER_DAY));
  const quizResults = useQuery(api.quizResults.forAdmin, skip ? "skip" : { since: quizSince });
  const chatTools = useQuery(api.chatToolCounts.forAdmin, skip ? "skip" : { since: quizSince });

  const dashboardData = useQuery(
    api.admin.getAdminDashboardData,
    isSigningOut || authLoading || !isAdmin ? "skip" : {
      page,
      pageSize: usersPer.size,
      sortBy: sortField,
      sortOrder,
      search: debouncedSearch || undefined,
    }
  );

  // Apply server-provided sort preference on initial load
  const [hasAppliedServerSort, setHasAppliedServerSort] = useState(false);
  if (dashboardData && !hasAppliedServerSort) {
    const pref = dashboardData.adminSortPreference;
    if (pref.sortBy !== sortField || pref.sortOrder !== sortOrder) {
      setSortField(pref.sortBy);
      setSortOrder(pref.sortOrder);
    }
    setHasAppliedServerSort(true);
  }

  // The last answer, kept while the next one loads. A sort, page or search
  // change is a new query whose answer starts undefined, and the page used to
  // drop back to its full-page skeleton for each one, unmounting the search
  // box mid-word. (Setting state during render, guarded, is React's own
  // pattern for deriving from a changing value.)
  const [kept, setKept] = useState(dashboardData);
  if (dashboardData !== undefined && dashboardData !== kept) setKept(dashboardData);
  const data = dashboardData ?? kept;
  const refreshing = dashboardData === undefined && kept !== undefined;

  const handlePageChange = useCallback((newPage: number) => {
    setPage(newPage);
  }, []);

  const handleSortChange = useCallback((field: string, order: "asc" | "desc") => {
    setSortField(field);
    setSortOrder(order);
    setPage(0);
  }, []);

  const handleSearchChange = useCallback((value: string) => {
    setSearch(value);
    setPage(0);
  }, []);

  // Not an admin: the query is skipped, so waiting for its data (as this did)
  // showed a skeleton forever instead of the refusal below.
  const denied = !authLoading && !isAdmin;

  // Loading state
  if (!denied && (authLoading || data === undefined)) {
    return (
      <div className="container mx-auto max-w-7xl px-4 py-8 space-y-8">
        {/* Header skeleton */}
        <div className="flex items-center gap-4 border-b-2 border-border pb-6">
          <Skeleton className="h-12 w-12" />
          <div className="space-y-2">
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-4 w-96" />
          </div>
        </div>

        {/* Stats grid skeleton */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-32" />
          ))}
        </div>

        {/* Table skeleton */}
        <Skeleton className="h-96" />
      </div>
    );
  }

  // Not admin
  if (denied || !data) {
    return (
      <div className="container mx-auto max-w-7xl px-4 py-8">
        <Card className="border-destructive">
          <CardHeader>
            <CardTitle className="flex items-center gap-3 text-destructive">
              <AlertCircle className="size-6" />
              Access denied
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground">
              You don’t have permission to access the admin dashboard.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // To review: whatever has something waiting comes first, and the tab's badge counts it all.
  const sections = [
    { id: "firm-claims", waiting: firmClaims ? firmClaims.review.length + firmClaims.edits.length : 0, content: <FirmClaimsPanel data={firmClaims} /> },
    {
      id: "reviews",
      waiting: reviews?.waiting.length ?? 0,
      content: (
        <div className="space-y-10">
          <ReviewsPanel data={reviews} />
          <AlertRatingsPanel data={alertRatings} />
          <ConsularReportsPanel data={consularReports} />
        </div>
      ),
    },
    { id: "timelines", waiting: timelinesWaiting(timelines), content: <TimelinesPanel data={timelines} /> },
  ];
  const reviewSections = [...sections].sort((a, b) => Number(b.waiting > 0) - Number(a.waiting > 0));
  const waitingTotal = sections.reduce((n, s) => n + s.waiting, 0);
  const digestAsked = typeof window !== "undefined" && window.location.hash === "#digest";

  return (
    <div className="container mx-auto max-w-7xl px-4 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-border pb-6">
        <div className="flex items-center gap-4">
          <div className="flex size-12 shrink-0 items-center justify-center bg-primary">
            <ShieldIcon className="size-6 text-primary-foreground" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className={APP_PAGE_TITLE}>
              Admin dashboard
            </h1>{" "}
            <p className="text-muted-foreground">
              Analytics, users, things to review, alerts and email
            </p>
          </div>
        </div>
        <Link
          href="/admin/security"
          className="flex min-h-[44px] items-center gap-2 border-2 border-foreground bg-background px-4 py-2 text-sm font-bold transition-[color,background-color,border-color,box-shadow,transform] shadow-hard-sm motion-safe:hover:-translate-y-[1px] hover:shadow-hard motion-safe:active:translate-y-0 active:shadow-hard-sm"
        >
          <ShieldIcon className="h-4 w-4" aria-hidden />
          Security
        </Link>
        {/* USCIS's demo: shown only while the server has it open (src/lib/uscis/demoOpen.ts). */}
        {uscisCalls ? (
          <Link href="/admin/uscis-calls" className="link inline-flex min-h-11 items-center text-sm font-bold">
            USCIS calls
          </Link>
        ) : null}
      </div>

      <UnsavedEdits>
        <AdminTabs
          tabs={[
            {
              id: "analytics",
              label: "Analytics",
              aliases: ["overview"],
              content: (
                <AnalyticsTab
                  skip={skip}
                  google={google}
                  googleSearch={googleSearch}
                  totals={{ accounts: data.totalUsers, cases: data.totalCasesInSystem }}
                  account={data}
                  uses={
                    <>
                      <QuizResultsPanel data={quizResults} />
                      <ChatToolsPanel data={chatTools} />
                    </>
                  }
                  latest={signals ? <ActivityPanel signals={signals} /> : <Skeleton className="h-48" />}
                />
              ),
            },
            {
              id: "users",
              label: "Users",
              badge: String(data.totalCount),
              content: (
                <div
                  className={refreshing ? "opacity-60 transition-opacity" : "transition-opacity"}
                  aria-busy={refreshing}
                >
                  <UsersTable
                    users={data.users}
                    totalCount={data.totalCount}
                    totalPages={data.totalPages}
                    page={data.page}
                    onPageChange={handlePageChange}
                    perPage={usersPer.size}
                    perOptions={usersPer.options}
                    onPerPage={(n) => {
                      usersPer.setSize(n);
                      setPage(0);
                    }}
                    sortField={sortField}
                    sortOrder={sortOrder}
                    onSortChange={handleSortChange}
                    search={search}
                    onSearchChange={handleSearchChange}
                  />
                </div>
              ),
            },
            {
              id: "review",
              label: "To review",
              aliases: ["firm-claims", "reviews", "timelines"],
              badge: waitingTotal > 0 ? `${waitingTotal} waiting` : null,
              content: (
                <div className="space-y-12">
                  <ScrollToSection ready={Boolean(firmClaims && reviews && timelines && alertRatings && consularReports)} />
                  {reviewSections.map((section) => (
                    <div key={section.id} id={section.id} data-admin-section className="scroll-mt-24">
                      {section.content}
                    </div>
                  ))}
                </div>
              ),
            },
            {
              id: "alerts",
              label: "Alerts and email",
              aliases: ["digest"],
              badge:
                inboxFilter && inboxFilter.held.length > 0
                  ? `${inboxFilter.held.length} held`
                  : delivery && delivery.outbox.queued > 0
                    ? `${delivery.outbox.queued} to send`
                    : null,
              content: (
                <div className="space-y-8">
                  <ScrollToSection ready={Boolean(signals && delivery)} />
                  <SupportInboxPanel />
                  {delivery ? <DeliveryPanel data={delivery} /> : <Skeleton className="h-96" />}
                  {signals ? <SubscriptionsPanel signals={signals} dolMonth={dolMonth} /> : <Skeleton className="h-64" />}
                  <TelegramPanel data={telegram} />
                  <details className="group/fold">
                    <summary className="flex min-h-12 cursor-pointer items-center gap-2 font-bold">
                      Daily email budgets <FoldCaret />
                    </summary>
                    <div className="mt-3">
                      {delivery ? <BudgetPools pools={delivery.pools} queue={delivery.confirmationQueue} day={delivery.emailDay} /> : <Skeleton className="h-64" />}
                    </div>
                  </details>
                  <details id="digest" data-admin-section className="group/fold scroll-mt-24" open={digestAsked || undefined}>
                    <summary className="flex min-h-12 cursor-pointer items-center gap-2 font-bold">
                      Weekly digest <FoldCaret />
                    </summary>
                    <div className="mt-3">{signals ? <DigestPanel signals={signals} /> : <Skeleton className="h-48" />}</div>
                  </details>
                </div>
              ),
            },
            {
              id: "scorecard",
              label: "Scorecard",
              content: (
                <div className="space-y-10">
                  <FigureScoresPanel />{" "}
                  <ScorecardPanel />
                </div>
              ),
            },
            {
              id: "developers",
              label: "Developers",
              content: <DevelopersPanel />,
            },
            {
              id: "monitor",
              label: "Monitor",
              content: (
                <div className="space-y-10">
                  <MonitorPanel />{" "}
                  <AlertRoutesPanel />
                </div>
              ),
            },
          ]}
        />
      </UnsavedEdits>
    </div>
  );
}
