"use client";

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import { USCIS_APPOINTMENTS } from "@convex/lib/savedFactUses";
import { useSavedFactUse } from "@/hooks/useSavedFactUse";
import { SavedFactAsk } from "./SavedFactAsk";

type Switches = { googleCalendarConnected?: boolean; calendarSyncEnabled?: boolean; calendarSyncBiometrics?: boolean; calendarSyncInterviews?: boolean };

/** Whether the case holds an appointment one of the account's own calendar switches would send (Settings, both start off). */
export function holdsCalendarAppointment(c: Record<string, unknown>, switches: Switches | null | undefined): boolean {
  return USCIS_APPOINTMENTS.some((a) => c.caseBasis === a.basis && !!c[a.field] && switches?.[a.preference] === true && !a.decided.some((f) => !!c[f]));
}

/**
 * The question whether an asylum case's appointments and an I-130 interview may go on the account's calendar
 * (`appointments`, convex/lib/savedFactUses.ts), on a case that holds one: only when it would reach a calendar, a
 * connected Google one or this case's own calendar address.
 */
export function AppointmentCalendarAsk({ caseId, caseData, profile }: { caseId: string; caseData: Record<string, unknown>; profile: Switches | null | undefined }) {
  const { ask } = useSavedFactUse("appointments");
  const fits = ask && holdsCalendarAppointment(caseData, profile);
  const google = profile?.googleCalendarConnected === true && profile.calendarSyncEnabled !== false && caseData.calendarSyncEnabled !== false;
  const feeds = useQuery(api.calendarFeeds.listMine, fits && !google ? {} : "skip");
  const reaches = google || (feeds?.some((f) => f.caseId === caseId && f.onSince !== null) ?? false);
  return fits && reaches ? <SavedFactAsk uses={["appointments"]} /> : null;
}
