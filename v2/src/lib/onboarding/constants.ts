import type { Side } from "@/lib/audience";
import { WAITING_HOME_NAME } from "@/lib/constants/navigation";
import type { ChecklistItem, UserRole, TourPhaseConfig } from "./types";

/** Roles offered during onboarding */
export const ONBOARDING_ROLES: {
  role: UserRole;
  description: string;
  icon: string;
}[] = [
  {
    // Listed FIRST. It is the largest group arriving here, and it gets its
    // own short path: one case number and an email when DOL moves it.
    role: "Waiting on my own case",
    description: "You're the applicant. Watch your case by email",
    icon: "UserCheck",
  },
  {
    role: "Immigration Attorney",
    description: "Managing PERM cases for clients",
    icon: "Scale",
  },
  {
    role: "Paralegal",
    description: "Assisting attorneys with case preparation",
    icon: "Briefcase",
  },
  {
    role: "HR Professional",
    description: "Handling PERM for company employees",
    icon: "Building2",
  },
  {
    role: "Employer/Petitioner",
    description: "Sponsoring a worker for permanent residency",
    icon: "UserCheck",
  },
  {
    role: "Other",
    description: "Exploring PERM Tracker",
    icon: "HelpCircle",
  },
];

/** Checklist items for the Getting Started widget */
export const CHECKLIST_ITEMS: ChecklistItem[] = [
  {
    id: "create_case",
    label: "Add your first case",
    description: "Paste its DOL case number, or type it in",
    href: "/cases/new",
  },
  {
    id: "add_dates",
    label: "Add dates to your case",
    description: "Enter PWD filing date, determination date, or other key dates",
    href: "/cases",
  },
  {
    id: "explore_calendar",
    label: "Explore the deadline calendar",
    description: "See all your case deadlines at a glance",
    href: "/calendar",
  },
  {
    id: "setup_notifications",
    label: "Set up notifications",
    description: "Never miss a deadline with email and push alerts",
    href: "/settings",
  },
  {
    id: "try_assistant",
    label: "Try the AI assistant",
    description: "Ask questions about your cases or PERM process",
  },
  {
    id: "explore_settings",
    label: "Explore settings",
    description: "Customize quiet hours, calendar sync, and more",
    href: "/settings",
  },
];

// "Getting started" for someone waiting on their own green card is fitted to their road: waitingChecklist.ts.

/**
 * The case manager's tour: four stops, all on the dashboard, what's due first. The cases, the calendar and the settings
 * are one stop, their links, rather than a page turned for each.
 */
export const TOUR_PHASES: TourPhaseConfig[] = [
  {
    phase: "dashboard",
    label: "Dashboard",
    page: "/dashboard",
    steps: [
      {
        element: "[data-tour='deadline-hero']",
        title: "What's due first",
        description: "Every deadline in your cases, late ones first. Open one to see its case.",
      },
      {
        element: "[data-tour='summary-tiles']",
        title: "Where your cases are",
        description: "How many cases are at each stage. Open a stage to see them.",
      },
      {
        // The header's own links on a computer, the menu that holds them on a phone.
        element: "[data-tour='nav-links'], [data-tour='nav-menu']",
        title: "Cases, calendar and settings",
        description: "All your cases in one list, and their deadlines on a calendar. Settings has email reminders and Google Calendar.",
      },
      {
        element: "[data-tour='chat-bubble']",
        title: "Ask about any case",
        description: "Try \"What's due this week?\" The assistant answers from your own cases.",
      },
    ],
  },
];

/**
 * The tour for someone waiting on their own green card: one short walk down "Your journey" on the dashboard
 * (src/components/greenCard/WaitingHome.tsx), never the case manager's deadlines, case list or calendar. It ends back at
 * the top, on the one thing to press. A stop whose part isn't on the page is left out by OnboardingTour.
 */
export const WAITING_TOUR_PHASES: TourPhaseConfig[] = [
  {
    phase: "dashboard",
    // The page's one name, as its heading and the menu say it.
    label: WAITING_HOME_NAME,
    page: "/dashboard",
    steps: [
      {
        element: "[data-tour='gc-road']",
        title: "Where your case is",
        description: "Your steps to a green card, with the one you're on marked.",
      },
      {
        element: "[data-tour='gc-peers']",
        title: "How you compare",
        description: "Where you stand beside people whose cases are like yours.",
      },
      {
        element: "[data-tour='gc-numbers']",
        title: "Your numbers",
        description: "The latest status of each case and receipt, and whether we email you when it changes.",
      },
      {
        element: "[data-tour='add-receipt']",
        title: "Add what you have",
        description: "A PERM case, a wage request or a USCIS receipt. We fill in the dates we can find.",
      },
    ],
  },
];

/** Each side's tour: the case manager's for the managing side, the green card home's for the waiting side. */
export function tourPhasesFor(side: Side): TourPhaseConfig[] {
  return side === "waiting" ? WAITING_TOUR_PHASES : TOUR_PHASES;
}
