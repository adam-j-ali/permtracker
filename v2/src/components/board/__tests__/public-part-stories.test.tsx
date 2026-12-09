// @vitest-environment jsdom
/**
 * The stories for the shared public parts render as they are (Storybook's portable stories), so a story that drifts
 * from its part's props fails here, not only in a Storybook build nobody runs on a push.
 *
 * The public forms post through the site's form relay and draw nothing without a Convex address, so the address is
 * set here as Storybook's environment sets it, and every form story draws its form. The browser notification boxes
 * draw only in a browser that takes push messages and with the site's push key set; the test's DOM takes none, so
 * it's given the two names the box looks for, and the key, as a browser that does.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { composeStories } from "@storybook/react";

import * as board from "@/components/board/BoardParts.stories";
import * as consular from "@/components/consular/InterviewEstimate.stories";
import * as figures from "@/components/data/FigureRow.stories";
import * as faq from "@/components/tools/FaqList.stories";
import * as share from "@/components/updates/ShareLine.stories";
import * as search from "@/components/search/CaseSearchBox.stories";
import * as bars from "@/components/data/BarRows.stories";
import * as plate from "@/components/tools/FigurePlate.stories";
import * as scroll from "@/components/ui/scroll-box.stories";
import * as pages from "@/components/ui/list-pages.stories";
import * as pageParts from "@/components/data/PageParts.stories";
import * as smallParts from "@/components/data/SmallParts.stories";
import * as toolParts from "@/components/tools/ToolParts.stories";
import * as controls from "@/components/ui/controls.stories";
import * as chartParts from "@/components/data/ChartParts.stories";
import * as notes from "@/components/data/Notes.stories";
import * as indexHeader from "@/components/data/IndexHeader.stories";
import * as caseBoxes from "@/components/tools/CaseBoxes.stories";
import * as monthCharts from "@/components/data/MonthCharts.stories";
import * as boardPickers from "@/components/board/BoardPickers.stories";
import * as lists from "@/components/ui/lists.stories";
import * as choices from "@/components/ui/choices.stories";
import * as linksAndPictures from "@/components/ui/links-and-pictures.stories";
import * as alertForms from "@/components/tools/AlertForms.stories";
import * as otherChannels from "@/components/tools/OtherChannels.stories";
import * as calculators from "@/components/tools/Calculators.stories";
import * as caseResults from "@/components/tools/CaseResults.stories";
import * as nextSteps from "@/components/tools/NextSteps.stories";
import * as answers from "@/components/tools/Answers.stories";
import * as lookups from "@/components/tools/Lookups.stories";
import * as overlays from "@/components/ui/overlays.stories";
import * as stageParts from "@/components/tools/StageParts.stories";
import * as caseRecords from "@/components/tools/CaseRecords.stories";
import * as estimates from "@/components/tools/Estimates.stories";
import * as tables from "@/components/tools/Tables.stories";
import * as guides from "@/components/tools/Guides.stories";
import * as diagrams from "@/components/tools/Diagrams.stories";
import * as charts from "@/components/tools/Charts.stories";
import * as dataCharts from "@/components/tools/DataCharts.stories";
import * as queue from "@/components/tools/Queue.stories";
import * as wageQueue from "@/components/tools/WageQueue.stories";
import * as uscisTimeline from "@/components/tools/UscisTimeline.stories";
import * as greenCardLines from "@/components/tools/GreenCardLines.stories";
import * as i485Queue from "@/components/tools/I485Queue.stories";
import * as priorityDate from "@/components/tools/PriorityDate.stories";
import * as estimators from "@/components/tools/Estimators.stories";
import * as employerLinks from "@/components/tools/EmployerLinks.stories";
import * as entityContext from "@/components/tools/EntityContext.stories";
import * as dataFrame from "@/components/tools/DataFrame.stories";
import * as caseStatus from "@/components/tools/CaseStatus.stories";
import * as caseEstimate from "@/components/tools/CaseEstimate.stories";
import * as caseLists from "@/components/tools/CaseLists.stories";

beforeAll(() => {
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example-123.convex.cloud");
  vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "story-key");
  vi.stubGlobal("PushManager", class {});
  Object.defineProperty(navigator, "serviceWorker", { value: {}, configurable: true });
});
afterAll(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "serviceWorker");
});
afterEach(cleanup);

const FILES = { board, consular, figures, faq, share, search, bars, plate, scroll, pages, pageParts, smallParts, toolParts, controls, chartParts, notes, indexHeader, caseBoxes, monthCharts, boardPickers, lists, choices, linksAndPictures, alertForms, otherChannels , calculators , caseResults , nextSteps , answers , lookups , overlays , stageParts , caseRecords , estimates , tables , guides , diagrams , charts , dataCharts , queue , wageQueue, uscisTimeline , greenCardLines , i485Queue , priorityDate , estimators , employerLinks , entityContext , dataFrame , caseStatus, caseEstimate, caseLists };

describe("the shared public parts' stories", () => {
  for (const [name, file] of Object.entries(FILES)) {
    const stories = composeStories(file);
    for (const [story, Story] of Object.entries(stories)) {
      it(`${name}: ${story} renders`, () => {
        const { container } = render(<Story />);
        expect(container.textContent?.trim().length).toBeGreaterThan(0);
      });
    }
  }

  it("fills each case list from its sample answers, not an empty or failed list", async () => {
    const lists = composeStories(caseLists);
    for (const Story of [lists.DecidedPermCases, lists.PermCasesFiledInAMonth, lists.WageRequests, lists.H1bLcas,
                         lists.SeasonalFilings]) {
      render(<Story />);
      expect((await screen.findAllByText(/Northwind Analytics Inc/, {}, { timeout: 5000 })).length).toBeGreaterThan(0);
      cleanup();
    }
    // With the search switched off, the list's place says so.
    render(<lists.ListPaused />);
    expect(screen.getByText("The list of cases is paused just now.")).toBeTruthy();
    cleanup();
    render(<lists.FindAFilingByEmployer />);
    expect((await screen.findAllByText(/Northwind Analytics Inc/, {}, { timeout: 5000 })).length).toBeGreaterThan(0);
  });

  it("draws the wait as a labelled figure", () => {
    const { ShortWait } = composeStories(board);
    render(<ShortWait />);
    expect(screen.getByRole("figure", { name: "From July 21, filed, to October 20, decided" })).toBeTruthy();
  });

  it("draws every alert form and every other channel, none left out for want of an address", () => {
    const forms = composeStories(alertForms);
    for (const Story of [forms.OneCase, forms.ManyCases, forms.BulletinLine, forms.ReceiptToType, forms.WeeklySummary]) {
      const { container, unmount } = render(<Story />);
      expect(container.querySelector("form")).not.toBeNull();
      unmount();
    }
    const { BrowserNotifications, TelegramForEveryKind } = composeStories(otherChannels);
    render(<BrowserNotifications />);
    expect(screen.getAllByText(/^Or a browser notification/)).toHaveLength(6);
    cleanup();
    render(<TelegramForEveryKind />);
    expect(screen.getAllByText("Or a Telegram message")).toHaveLength(5);
  });
});
