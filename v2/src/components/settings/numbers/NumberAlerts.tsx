"use client";

import Link from "next/link";
import { useMutation } from "convex/react";
import { BellRingingIcon, DeviceMobileIcon } from "@phosphor-icons/react";

import { AlertControl, type AlertReply } from "@/components/numbers/AlertControl";
import { ReceiptAlertControl } from "@/components/receipts/ReceiptParts";
import { startBrowserAlert, stopBrowserAlert } from "@/lib/browserAlerts";
import { normaliseFlagCaseNumber } from "@/lib/flagCaseNumber";
import type { AccountNumberList, AccountNumberRow } from "@/lib/numberStatuses";
import { api } from "@convex/_generated/api";

import type { ThisBrowser } from "./useThisBrowser";

/** The email alert on one number, switched the way its kind of number is. Nothing for a number no email can follow. */
export function NumberEmail({ row, list }: { row: AccountNumberRow; list: Pick<AccountNumberList, "canWatch" | "caseEmails"> }) {
  if (row.email === "none") return null;
  if (row.kind !== "receipt") return <DolEmail row={row} caseEmails={list.caseEmails} />;
  return (
    <ReceiptAlertControl
      item={{ caseId: row.caseId, field: row.receiptField, form: row.form, receipt: row.number, watch: { state: row.email } }}
      canWatch={list.canWatch}
    />
  );
}

/**
 * A DOL number's email. A saved case checks one DOL number and emails its changes; a number can also be followed by
 * itself, from its public page. Stop ends both.
 */
function DolEmail({ row, caseEmails }: { row: AccountNumberRow; caseEmails: boolean }) {
  const setWatch = useMutation(api.cases.setWatchEnabled);
  const turnOff = useMutation(api.emailPrefs.turnOffMine);
  const { caseId, followId, watched } = row;
  if (row.email === "off" && !normaliseFlagCaseNumber(row.number)) return null;
  if (row.email === "off" && !watched) return <p className="text-base">The emails about this case follow the other DOL number.</p>;
  if (row.email === "off" && !caseEmails) {
    return (
      <p className="text-base">
        Emails about your cases are off.{" "}
        <Link href="/settings?tab=notifications" className="link inline-flex min-h-11 items-center">
          Turn them on in Notifications
        </Link>
      </p>
    );
  }
  const label = `${row.form} ${row.number}`;
  return (
    <AlertControl
      state={row.email === "pending" ? "pending" : row.email === "on" ? "on" : "off"}
      onWords="We email you when DOL changes the status."
      start={
        caseId && {
          words: "Email me changes",
          label: `Email me changes to the ${label}`,
          Icon: BellRingingIcon,
          cta: "settings-dol-watch",
          run: async () => {
            await setWatch({ id: caseId, enabled: true });
            return { message: `We'll email you when DOL changes ${row.number}.` };
          },
        }
      }
      stop={{
        label: `Stop the email alert for the ${label}`,
        run: async () => {
          if (followId) await turnOff({ kind: "case", id: followId });
          if (caseId && watched) await setWatch({ id: caseId, enabled: false });
          return { message: `We've stopped the emails about ${row.number}.${caseId && watched ? " The case won't show DOL's new statuses until you turn the checks back on." : ""}` };
        },
      }}
    />
  );
}

/** The browser routes of each kind of number, and the field each names it in. */
const PHONE_ROUTES = {
  case: { subscribePath: "/case-alert/push", stopPath: "/case-alert/push/stop", field: "caseNumber" },
  receipt: { subscribePath: "/uscis-alert/push", stopPath: "/uscis-alert/push/stop", field: "receipt" },
} as const;

/** Stop this browser's notifications about one number. */
export async function stopPhone(row: AccountNumberRow, browser: ThisBrowser): Promise<AlertReply> {
  if (row.kind === "visa" || !row.phone || !browser.address) return { message: "" };
  const { stopPath, field } = PHONE_ROUTES[row.kind];
  return await stopBrowserAlert({ stopPath, endpoint: browser.address.endpoint, fields: { [field]: row.number } });
}

/** This phone's or computer's own notification for one number, on or off here and nowhere else. */
export function NumberPhone({ row, browser }: { row: AccountNumberRow; browser: ThisBrowser }) {
  if (row.kind === "visa" || row.phone === null || browser.place !== "ready") return null;
  if (row.kind === "case" && !normaliseFlagCaseNumber(row.number)) return null;
  const { subscribePath, stopPath, field } = PHONE_ROUTES[row.kind];
  const label = `${row.form} ${row.number}`;
  return (
    <AlertControl
      second
      state={row.phone ? "on" : "off"}
      onWords="This device is notified when the status changes."
      start={{
        words: "Notify this device",
        label: `Notify this device when the ${label} changes`,
        Icon: DeviceMobileIcon,
        cta: "settings-number-phone",
        run: async () => {
          const said = await startBrowserAlert({ subscribePath, stopPath, fields: { [field]: row.number } });
          await browser.refresh();
          return { ok: said.ok, message: said.message ?? "This device will be notified when the status changes." };
        },
      }}
      stop={{ label: `Stop notifying this device about the ${label}`, run: () => stopPhone(row, browser) }}
    />
  );
}
