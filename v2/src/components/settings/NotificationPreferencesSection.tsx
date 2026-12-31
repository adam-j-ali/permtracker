"use client";

import { DEFAULT_REMINDER_DAYS, DEFAULT_URGENT_DAYS, REMINDER_DAY_OPTIONS } from "@convex/lib/userDefaults";
import { useState, useEffect, useCallback, useRef } from "react";
import { analytics } from "@/lib/analytics";
import { useMutation, useAction } from "convex/react";
import { api } from "@convex/_generated/api";
import { Switch } from "@/components/ui/switch";
import { SwitchNote, switchLabelId, switchNaming } from "@/components/ui/switch-note";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { CaretDownIcon, CheckIcon, CircleNotchIcon, MinusIcon, PaperPlaneTiltIcon as Send, PlusIcon, WarningIcon as AlertTriangle } from "@phosphor-icons/react";
import { toast } from "@/lib/toast";
import { ChoiceRow } from "@/components/ui/choice-row";
import { FIRM_DAY_EMAIL_ON } from "@convex/lib/firmDayEmailSwitch";
import { MAIL_KINDS } from "@/lib/mailKinds";
import { SettingsCard } from "./SettingsCard";
import { ToneBadge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { SavedFactAsk } from "@/components/cases/detail/SavedFactAsk";
import { MailSubscriptionsCard } from "./MailSubscriptionsCard";
import { PageBrowserAlertsRow } from "./PageBrowserAlertsRow";
import { QuietPushRow } from "./QuietPushRow";
import { TelegramAccountRow } from "./TelegramAccountRow";
import { TELEGRAM_ON, TELEGRAM_STOP_LINE } from "@/lib/alertChannels";
import { isPushRefusal, PUSH_REFUSED_WORDS } from "@/lib/pushErrors";
import { plainError } from "@/lib/caseWriteErrors";
import { captureError } from "@/lib/sentry";
import {
  isPushSupported,
  getPushSubscriptionStatus,
  subscribeToPush,
  unsubscribeFromPush,
  type PushSubscriptionStatus,
} from "@/lib/pushSubscription";
import { keepWhole } from "@/components/ui/keep-whole";
import { InstallPanel } from "@/components/pwa/InstallPanel";
import { useOnboardingOptional } from "@/components/onboarding/OnboardingProvider";
import { useInstallPrompt } from "@/components/pwa/InstallPrompt";
import { lowerFirst } from "@convex/lib/format";

// ============================================================================
// CONSTANTS
// ============================================================================

const REMINDER_OPTIONS = REMINDER_DAY_OPTIONS;
const MIN_URGENT_DAYS = 1;
const MAX_URGENT_DAYS = 30;

const DEADLINE_TYPES = [
  { key: "emailDeadlineReminderPwd", label: "PWD expiration", description: "Prevailing wage determination deadlines" },
  { key: "emailDeadlineReminderRecruitment", label: "Recruitment", description: "Job posting and recruitment deadlines" },
  { key: "emailDeadlineReminderEta9089", label: "ETA 9089", description: "Labor certification filing deadlines" },
  // One switch covers the I-140's dates and every form's RFE response (DEADLINE_REMINDER_SWITCH), so its name says both.
  {
    key: "emailDeadlineReminderI140",
    label: "I-140 and RFE responses",
    description: "Immigration petition filing deadlines, RFE response due dates on any form, and USCIS's last day on a premium I-140",
  },
  { key: "emailDeadlineReminderRfi", label: "RFI response", description: "Request for information due dates" },
  // An H-1B or H-2 case's dates, one switch for all of them (DEADLINE_REMINDER_SWITCH).
  {
    key: "emailDeadlineReminderWorkVisa",
    label: "H-1B and H-2",
    description: "H-2 job order and application deadlines, the H-2 recruitment report, the end of an H-1B stay and the years allowed in status",
  },
  // A pending I-485's work permit card and travel document, one switch for both (DEADLINE_REMINDER_SWITCH).
  {
    key: "emailDeadlineReminderEadAp",
    label: "Work permit and travel document",
    description: "The day the work permit card or the travel document expires, while the I-485 is pending",
  },
  // An I-751 case's two days, their own switch (DEADLINE_REMINDER_SWITCH).
  {
    key: "emailDeadlineReminderI751",
    label: "I-751",
    description: "The day the 90 days to file the I-751 open, and the day the conditional green card ends",
  },
  // A naturalization case's first day to file, shown only once it may be reminded (n400RemindersOpen).
  {
    key: "emailDeadlineReminderN400",
    label: "N-400",
    description: "The first day you can file for citizenship",
  },
  // An OPT case's days, shown only once they may be reminded (optRemindersOpen).
  {
    key: "emailDeadlineReminderOpt",
    label: "OPT and STEM OPT",
    description: "The day your OPT ends, the unemployment limit, and a STEM extension's validation reports and self-evaluations",
  },
  // The days the person has to appear, a switch each (DEADLINE_REMINDER_SWITCH).
  {
    key: "emailDeadlineReminderCourt",
    label: "Court hearings",
    description: "Each immigration court hearing on a case",
  },
  {
    key: "emailDeadlineReminderAsylum",
    label: "Asylum interviews",
    description: "The day of an asylum interview, until the case is decided",
  },
  // The weekly reminder to look at a visa status again, shown only once a case may keep one (visaStatusOpen).
  {
    key: "emailDeadlineReminderVisaStatus",
    label: "Visa status",
    description: "A week after your last look at State's visa status page, while the status can still change",
  },
  // The notice that NVC has reached a case's own day, shown only once it can come (nvcDayNoticeOpen).
  {
    key: "emailDeadlineReminderNvc",
    label: "National Visa Center",
    description: "When NVC reaches the day it received a case, or the day its DS-260 went in",
  },
] as const;

type DeadlineTypeKey = typeof DEADLINE_TYPES[number]["key"];

/**
 * The deadlines someone waiting on their own case has: the I-140's filing window, their own H-1B's end, the work
 * permit and travel document, the I-751, the first day to file the N-400, an OPT case's days, and a hearing or an asylum interview. The wage request, recruitment, the ETA 9089 and an
 * RFI are the employer's and the attorney's work, so the waiting side doesn't see those switches (their stored values stay as they are).
 */
const WAITING_DEADLINE_KEYS: ReadonlySet<DeadlineTypeKey> = new Set([
  "emailDeadlineReminderI140",
  "emailDeadlineReminderWorkVisa",
  "emailDeadlineReminderEadAp",
  "emailDeadlineReminderI751",
  "emailDeadlineReminderN400",
  "emailDeadlineReminderOpt",
  "emailDeadlineReminderCourt",
  "emailDeadlineReminderAsylum",
  "emailDeadlineReminderVisaStatus",
  "emailDeadlineReminderNvc",
]);

/**
 * The deadline switches a side sees: WAITING_DEADLINE_KEYS for the waiting side, every one for a case manager, and the
 * N-400's, OPT's, the visa status's and NVC's only while each is open (`n400Open`, `optOpen`, `visaOpen`, `nvcOpen`).
 */
export function deadlineSwitchesFor(waiting: boolean, n400Open: boolean, optOpen = false, visaOpen = false, nvcOpen = false): readonly (typeof DEADLINE_TYPES)[number][] {
  return DEADLINE_TYPES.filter(
    (t) =>
      (!waiting || WAITING_DEADLINE_KEYS.has(t.key)) &&
      (n400Open || t.key !== "emailDeadlineReminderN400") &&
      (optOpen || t.key !== "emailDeadlineReminderOpt") &&
      (visaOpen || t.key !== "emailDeadlineReminderVisaStatus") &&
      (nvcOpen || t.key !== "emailDeadlineReminderNvc"),
  );
}

// ============================================================================
// TYPES
// ============================================================================

export interface NotificationPreferencesSectionProps {
  // Every key is required, so a switch the page forgets to pass fails the
  // typecheck: a missing one starts from its default and reads "on" for an
  // account that turned it off.
  profile: {
    emailNotificationsEnabled: boolean | undefined;
    emailDeadlineReminders: boolean | undefined;
    emailDeadlineReminderPwd: boolean | undefined;
    emailDeadlineReminderRecruitment: boolean | undefined;
    emailDeadlineReminderEta9089: boolean | undefined;
    emailDeadlineReminderI140: boolean | undefined;
    emailDeadlineReminderRfi: boolean | undefined;
    emailDeadlineReminderWorkVisa: boolean | undefined;
    emailDeadlineReminderEadAp: boolean | undefined;
    emailDeadlineReminderI751: boolean | undefined;
    emailDeadlineReminderN400: boolean | undefined;
    emailDeadlineReminderOpt: boolean | undefined;
    emailDeadlineReminderCourt: boolean | undefined;
    emailDeadlineReminderAsylum: boolean | undefined;
    emailDeadlineReminderVisaStatus: boolean | undefined;
    emailDeadlineReminderNvc: boolean | undefined;
    emailStatusUpdates: boolean | undefined;
    emailStatusUpdatesDaily?: boolean | undefined;
    emailClientDates: boolean | undefined;
    emailClientAsks: boolean | undefined;
    emailWeeklyDigest: boolean | undefined;
    watchSavedCases: boolean | undefined;
    pushNotificationsEnabled: boolean | undefined;
    reminderDaysBefore: number[] | undefined;
    urgentDeadlineDays: number | undefined;
  };
  userEmail: string;
  /** Whether a naturalization case's first day to file may be reminded yet (useN400RemindersOpen): its line shows then. */
  n400RemindersOpen?: boolean;
  /** Whether an OPT case's days may be reminded yet (useOptRemindersOpen): their line shows then. */
  optRemindersOpen?: boolean;
  visaStatusOpen?: boolean;
  nvcNoticeOpen?: boolean;
  /** Whether a client may suggest a date for a case the firm shares yet (suggestedDates.isOpen). */
  clientDatesOpen?: boolean;
  /** Whether a firm shares a case with this account and may ask them for things (clientAsks.settingShown). */
  clientAsksShown?: boolean;
}

// ============================================================================
// SHARED COMPONENTS
// ============================================================================

interface ToggleRowProps {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  indented?: boolean;
}

type StatusWhen = "now" | "daily" | "off";

const STATUS_WHEN_OPTIONS: readonly { value: StatusWhen; label: string }[] = [
  { value: "now", label: "Right away" },
  { value: "daily", label: "Once a day" },
  { value: "off", label: "Off" },
];

/** A setting and its switch. Off-limits rows stay readable, in muted ink. */
function ToggleRow({
  id, label, description, checked, onCheckedChange,
  disabled = false, indented = false,
}: ToggleRowProps): React.ReactElement {
  return (
    <div className={cn("flex items-center justify-between gap-4", indented && "ml-2 border-l border-border pl-4")}>
      <div className="flex-1 space-y-0.5">
        <Label id={switchLabelId(id)} htmlFor={id} className={cn("text-sm font-medium", disabled && "text-muted-foreground")}>
          {keepWhole(label)}
        </Label>
        <SwitchNote id={id}>{keepWhole(description)}</SwitchNote>
      </div>
      <Switch id={id} {...switchNaming(id)} checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} />
    </div>
  );
}

interface WarningBannerProps {
  visible: boolean;
  children: React.ReactNode;
  variant?: "warning" | "muted";
}

function WarningBanner({ visible, children, variant = "warning" }: WarningBannerProps): React.ReactElement | null {
  const styles = variant === "warning"
    ? "bg-data-warn/15 border-black border-l-[6px] border-l-data-warn text-foreground"
    : "bg-muted border-border text-muted-foreground";

  if (!visible) return null;
  return (
    <div className={cn("flex items-center gap-2 border-2 px-3 py-2 text-sm", styles)}>
      <AlertTriangle weight="fill" className="size-4 shrink-0 text-data-warn-ink" aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}

interface TestButtonProps {
  onClick: () => void;
  disabled: boolean;
  loading: boolean;
  justSent: boolean;
  label: string;
  sentLabel?: string;
}

function TestButton({ onClick, disabled, loading, justSent, label, sentLabel = "Sent" }: TestButtonProps): React.ReactElement {
  return (
    <Button variant="outline" onClick={onClick} disabled={disabled} loading={loading} loadingText="Sending...">
      {justSent ? (
        <CheckIcon className="size-4 text-primary-text" aria-hidden="true" />
      ) : (
        <Send className="size-4" aria-hidden="true" />
      )}
      {justSent ? sentLabel : label}
    </Button>
  );
}

// ============================================================================
// PUSH STATUS BADGE
// ============================================================================

interface PushStatusBadgeProps {
  status: PushSubscriptionStatus | null;
  enabled: boolean;
}

function PushStatusBadge({ status, enabled }: PushStatusBadgeProps): React.ReactElement {
  if (!status?.supported) return <ToneBadge tone="flat">Not supported</ToneBadge>;
  if (status.permission === "denied") return <ToneBadge tone="bad">Blocked</ToneBadge>;
  if (enabled && status.subscribed) return <ToneBadge tone="good">Enabled</ToneBadge>;
  return <ToneBadge tone="flat">Disabled</ToneBadge>;
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================

export default function NotificationPreferencesSection({
  profile,
  userEmail,
  n400RemindersOpen = false,
  optRemindersOpen = false,
  visaStatusOpen = false,
  nvcNoticeOpen = false,
  clientDatesOpen = false,
  clientAsksShown = false,
}: NotificationPreferencesSectionProps): React.ReactElement {
  const waitingSide = useOnboardingOptional()?.side === "waiting";
  const shownDeadlines = deadlineSwitchesFor(waitingSide, n400RemindersOpen, optRemindersOpen, visaStatusOpen, nvcNoticeOpen);
  // Email toggles state
  const [emailEnabled, setEmailEnabled] = useState(profile.emailNotificationsEnabled ?? true);
  const [deadlineReminders, setDeadlineReminders] = useState(profile.emailDeadlineReminders ?? true);
  const [deadlineRemindersExpanded, setDeadlineRemindersExpanded] = useState(false);
  const [statusUpdates, setStatusUpdates] = useState(profile.emailStatusUpdates ?? false);
  const [statusDaily, setStatusDaily] = useState(profile.emailStatusUpdatesDaily ?? false);
  const [clientDates, setClientDates] = useState(profile.emailClientDates ?? true);
  const [clientAsks, setClientAsks] = useState(profile.emailClientAsks ?? true);
  const [weeklyDigest, setWeeklyDigest] = useState(profile.emailWeeklyDigest ?? true);
  const [watchSaved, setWatchSaved] = useState(profile.watchSavedCases ?? true);

  // Marketing email subscription (Resend Audiences)
  const [marketingSubscribed, setMarketingSubscribed] = useState<boolean | null>(null);
  const [marketingLoading, setMarketingLoading] = useState(true);
  const getMarketingStatus = useAction(api.marketingEmail.getMarketingSubscriptionStatus);
  const updateMarketingSub = useAction(api.marketingEmail.updateMarketingSubscription);

  useEffect(() => {
    if (!userEmail) { setMarketingLoading(false); return; }
    getMarketingStatus({ email: userEmail })
      .then((status) => { setMarketingSubscribed(status); setMarketingLoading(false); })
      .catch((err) => { console.error("[MarketingToggle] Failed to fetch status:", err); setMarketingLoading(false); });
  }, [userEmail]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleMarketingToggle = useCallback(async (value: boolean) => {
    setMarketingSubscribed(value);
    try {
      await updateMarketingSub({ email: userEmail, subscribed: value });
      toast.success(value ? "Subscribed to product updates" : "Unsubscribed from product updates");
    } catch (error) {
      setMarketingSubscribed(!value);
      captureError(error, { operation: "updateMarketingSubscription" });
      toast.error("Couldn’t update the subscription. Try again.");
    }
  }, [updateMarketingSub, userEmail]);

  // Deadline type states (consolidated into object)
  const [deadlineTypes, setDeadlineTypes] = useState<Record<DeadlineTypeKey, boolean>>({
    emailDeadlineReminderPwd: profile.emailDeadlineReminderPwd ?? true,
    emailDeadlineReminderRecruitment: profile.emailDeadlineReminderRecruitment ?? true,
    emailDeadlineReminderEta9089: profile.emailDeadlineReminderEta9089 ?? true,
    emailDeadlineReminderI140: profile.emailDeadlineReminderI140 ?? true,
    emailDeadlineReminderRfi: profile.emailDeadlineReminderRfi ?? true,
    emailDeadlineReminderWorkVisa: profile.emailDeadlineReminderWorkVisa ?? true,
    emailDeadlineReminderEadAp: profile.emailDeadlineReminderEadAp ?? true,
    emailDeadlineReminderI751: profile.emailDeadlineReminderI751 ?? true,
    emailDeadlineReminderN400: profile.emailDeadlineReminderN400 ?? true,
    emailDeadlineReminderOpt: profile.emailDeadlineReminderOpt ?? true,
    emailDeadlineReminderCourt: profile.emailDeadlineReminderCourt ?? true,
    emailDeadlineReminderAsylum: profile.emailDeadlineReminderAsylum ?? true,
    emailDeadlineReminderVisaStatus: profile.emailDeadlineReminderVisaStatus ?? true,
    emailDeadlineReminderNvc: profile.emailDeadlineReminderNvc ?? true,
  });

  // An iPhone or iPad delivers push only to a site opened from the home screen, so its Safari has no push at all.
  const { view: installView } = useInstallPrompt("settings");
  const needsHomeScreen = installView?.kind === "steps" && installView.guide.startsWith("iphone");

  // Push notification state
  const [pushEnabled, setPushEnabled] = useState(profile.pushNotificationsEnabled ?? false);
  const [pushStatus, setPushStatus] = useState<PushSubscriptionStatus | null>(null);
  const [isUpdatingPush, setIsUpdatingPush] = useState(false);

  // Test states
  const [isSendingTestEmail, setIsSendingTestEmail] = useState(false);
  const [justSentTestEmail, setJustSentTestEmail] = useState(false);
  const [isSendingTestPush, setIsSendingTestPush] = useState(false);
  const [justSentTestPush, setJustSentTestPush] = useState(false);

  // Reminder settings state
  const [reminderDays, setReminderDays] = useState<number[]>(() => {
    if (profile.reminderDaysBefore && profile.reminderDaysBefore.length > 0) {
      return profile.reminderDaysBefore.map(n => Number(n));
    }
    return [...DEFAULT_REMINDER_DAYS];
  });
  const [urgentDays, setUrgentDays] = useState(() => {
    return profile.urgentDeadlineDays !== undefined ? Number(profile.urgentDeadlineDays) : DEFAULT_URGENT_DAYS;
  });
  const [isUpdatingUrgentDays, setIsUpdatingUrgentDays] = useState(false);

  // Mutations and actions
  const updateProfile = useMutation(api.users.updateUserProfile);
  const sendTestEmail = useAction(api.notificationActions.sendTestEmail);
  const savePushSubscription = useMutation(api.users.savePushSubscription);
  const removePushSubscription = useMutation(api.users.removePushSubscription);
  const sendTestPush = useAction(api.pushNotifications.sendTestPush);

  // Check push subscription status on mount
  useEffect(() => {
    if (isPushSupported()) {
      getPushSubscriptionStatus()
        .then(setPushStatus)
        .catch((error) => {
          console.error("Failed to get push subscription status:", error);
          setPushStatus({ supported: true, permission: "default", subscribed: false });
        });
    } else {
      setPushStatus({ supported: false, permission: "unsupported", subscribed: false });
    }
  }, []);

  // Generic toggle handler with optimistic update
  const handleToggle = useCallback(async (
    field: string,
    value: boolean,
    setLocal: (value: boolean) => void
  ): Promise<void> => {
    setLocal(value);
    try {
      await updateProfile({ [field]: value });
      analytics.capture("notification_preferences_updated", { field, value });
      toast.success("Settings updated");
    } catch (error) {
      setLocal(!value);
      console.error("Failed to update notification setting:", error);
      captureError(error, { operation: "updateNotificationSetting" });
      toast.error("Couldn’t save your settings. Try again.");
    }
  }, [updateProfile]);

  // Case updates: when they're sent, one choice over the switch and its "once a day" (FIRM_DAY_EMAIL_ON).
  const handleStatusWhen = async (when: StatusWhen): Promise<void> => {
    const before = { on: statusUpdates, daily: statusDaily };
    const on = when !== "off";
    const daily = when === "daily";
    setStatusUpdates(on);
    setStatusDaily(daily);
    try {
      await updateProfile(on ? { emailStatusUpdates: true, emailStatusUpdatesDaily: daily } : { emailStatusUpdates: false });
      analytics.capture("notification_preferences_updated", { field: "emailStatusUpdates", value: when });
      toast.success("Settings updated");
    } catch (error) {
      setStatusUpdates(before.on);
      setStatusDaily(before.daily);
      captureError(error, { operation: "updateNotificationSetting" });
      toast.error("Couldn’t save your settings. Try again.");
    }
  };

  // Deadline type toggle handler
  const handleDeadlineTypeToggle = useCallback(async (key: DeadlineTypeKey, value: boolean): Promise<void> => {
    setDeadlineTypes(prev => ({ ...prev, [key]: value }));
    try {
      await updateProfile({ [key]: value });
      toast.success("Settings updated");
    } catch (error) {
      setDeadlineTypes(prev => ({ ...prev, [key]: !value }));
      console.error("Failed to update deadline type setting:", error);
      captureError(error, { operation: "updateDeadlineTypeSetting" });
      toast.error("Couldn’t save your settings. Try again.");
    }
  }, [updateProfile]);

  // Master email toggle handler
  const handleMasterToggle = useCallback(async (value: boolean): Promise<void> => {
    setEmailEnabled(value);
    try {
      await updateProfile({ emailNotificationsEnabled: value });
      toast.success(value ? "Email notifications enabled" : "Email notifications disabled");
    } catch (error) {
      setEmailEnabled(!value);
      console.error("Failed to update email notifications:", error);
      captureError(error, { operation: "toggleEmailNotifications" });
      toast.error("Couldn’t save your settings. Try again.");
    }
  }, [updateProfile]);

  // Push notification toggle handler
  const handlePushToggle = useCallback(async (value: boolean): Promise<void> => {
    if (!pushStatus?.supported) {
      toast.error("Push notifications aren’t supported in this browser");
      return;
    }
    if (pushStatus.permission === "denied") {
      toast.error("Push notifications are blocked. Please enable them in your browser settings.");
      return;
    }

    setIsUpdatingPush(true);
    try {
      if (value) {
        const subscription = await subscribeToPush();
        if (subscription) {
          await savePushSubscription({ subscription });
          setPushEnabled(true);
          toast.success("Push notifications enabled");
        }
      } else {
        await unsubscribeFromPush();
        await removePushSubscription();
        setPushEnabled(false);
        toast.success("Push notifications disabled");
      }
      const newStatus = await getPushSubscriptionStatus();
      setPushStatus(newStatus);
    } catch (error) {
      if (isPushRefusal(error)) {
        toast.error(PUSH_REFUSED_WORDS);
      } else {
        console.error("Failed to update push notifications:", error);
        captureError(error, { operation: "togglePushNotifications" });
        toast.error(plainError(error, "Couldn’t change push notifications. Try again."));
      }
    } finally {
      setIsUpdatingPush(false);
    }
  }, [pushStatus, savePushSubscription, removePushSubscription]);

  // Test email handler
  // The "sent" marks clear after two seconds; a section that unmounts first clears its timers, so none fires after.
  const flashTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => flashTimers.current.forEach(clearTimeout), []);

  const handleSendTestEmail = useCallback(async (): Promise<void> => {
    setIsSendingTestEmail(true);
    try {
      await sendTestEmail({ email: userEmail });
      toast.success("Test email sent. Check your inbox.");
      setJustSentTestEmail(true);
      flashTimers.current.push(setTimeout(() => setJustSentTestEmail(false), 2000));
    } catch (error) {
      console.error("Failed to send test email:", error);
      captureError(error, { operation: "sendTestEmail" });
      toast.error("Couldn’t send the test email. Try again.");
    } finally {
      setIsSendingTestEmail(false);
    }
  }, [sendTestEmail, userEmail]);

  // Test push handler
  const handleSendTestPush = useCallback(async (): Promise<void> => {
    setIsSendingTestPush(true);
    try {
      await sendTestPush();
      toast.success("Test push notification sent");
      setJustSentTestPush(true);
      flashTimers.current.push(setTimeout(() => setJustSentTestPush(false), 2000));
    } catch (error) {
      console.error("Failed to send test push:", error);
      captureError(error, { operation: "sendTestPush" });
      toast.error(plainError(error, "Couldn’t send the test notification. Try again."));
    } finally {
      setIsSendingTestPush(false);
    }
  }, [sendTestPush]);

  // Reminder days change handler
  const handleReminderDayChange = useCallback(async (day: number, checked: boolean): Promise<void> => {
    let newDays: number[];
    if (checked) {
      newDays = [...reminderDays, day].sort((a, b) => a - b);
    } else {
      if (reminderDays.length === 1) {
        toast.error("Keep at least one reminder day");
        return;
      }
      newDays = reminderDays.filter(d => d !== day);
    }

    const previousDays = reminderDays;
    setReminderDays(newDays);
    try {
      await updateProfile({ reminderDaysBefore: newDays });
      toast.success("Reminder days updated");
    } catch (error) {
      setReminderDays(previousDays);
      console.error("Failed to update reminder days:", error);
      captureError(error, { operation: "updateReminderDays" });
      toast.error("Couldn’t save the reminder days. Try again.");
    }
  }, [reminderDays, updateProfile]);

  // Urgent days change handler
  const handleUrgentDaysChange = useCallback(async (value: number): Promise<void> => {
    if (value < MIN_URGENT_DAYS || value > MAX_URGENT_DAYS || isNaN(value)) return;

    const previousValue = urgentDays;
    setUrgentDays(value);
    setIsUpdatingUrgentDays(true);
    try {
      await updateProfile({ urgentDeadlineDays: value });
      toast.success("Saved. That’s when a deadline shows as urgent.");
    } catch (error) {
      setUrgentDays(previousValue);
      console.error("Failed to update urgent threshold:", error);
      captureError(error, { operation: "updateUrgentThreshold" });
      toast.error("Couldn’t save when a deadline shows as urgent. Try again.");
    } finally {
      setIsUpdatingUrgentDays(false);
    }
  }, [urgentDays, updateProfile]);

  // Weekly digest toggle with undo toast
  const handleWeeklyDigestToggle = useCallback((value: boolean): void => {
    if (!value) {
      toast(`${MAIL_KINDS.digest.name} turned off`, {
        description: "It won’t arrive any more.",
        action: {
          label: "Undo",
          onClick: () => handleToggle("emailWeeklyDigest", true, setWeeklyDigest),
        },
      });
    }
    handleToggle("emailWeeklyDigest", value, setWeeklyDigest);
  }, [handleToggle]);

  return (
    <div className="space-y-8">
      {/* Email Notifications Section */}
      <SettingsCard boxed picture="email" title="Email notifications" description="Control which email notifications you receive">
        <div className="space-y-5">
          <ToggleRow
            id="email-notifications-enabled"
            label="Email notifications"
            description="Receive notifications via email"
            checked={emailEnabled}
            onCheckedChange={handleMasterToggle}
          />

          <WarningBanner visible={!emailEnabled}>
            Emails about your cases are off. Sign-in codes still come, and the alerts you set up on the site&apos;s pages have
            their own switches.
          </WarningBanner>

          <div className="space-y-4 pt-2">
            {/* Deadline reminders, with the types they cover folded under them */}
            <div className="ml-2 border-l-2 border-border pl-4">
              <div className="flex items-center justify-between gap-4">
                <button
                  type="button"
                  onClick={() => setDeadlineRemindersExpanded(!deadlineRemindersExpanded)}
                  disabled={!emailEnabled}
                  aria-expanded={deadlineRemindersExpanded}
                  className="flex min-h-11 flex-1 items-start gap-2 text-left disabled:cursor-not-allowed"
                >
                  <CaretDownIcon
                    className={"fold-caret mt-0.5 size-4 shrink-0 text-muted-foreground"}
                    aria-hidden="true"
                  />
                  <span className="flex-1 space-y-0.5">
                    <span className={cn("block text-sm font-medium", !emailEnabled && "text-muted-foreground")}>
                      {MAIL_KINDS.reminders.name}
                    </span>{" "}
                    <span className="block text-sm text-muted-foreground">{keepWhole(MAIL_KINDS.reminders.what)}</span>
                  </span>
                </button>
                <Switch
                  id="email-deadline-reminders"
                  aria-label={MAIL_KINDS.reminders.name}
                  checked={deadlineReminders}
                  onCheckedChange={(value) => handleToggle("emailDeadlineReminders", value, setDeadlineReminders)}
                  disabled={!emailEnabled}
                />
              </div>

              {deadlineRemindersExpanded && (
                <div className="mt-3 ml-6 space-y-3 border-l border-border pl-4">
                  <p className="text-sm text-muted-foreground">Which deadlines to remind you about:</p>
                  {shownDeadlines.map((type) => {
                    const isDisabled = !emailEnabled || !deadlineReminders;
                    return (
                      <ToggleRow
                        key={type.key}
                        id={type.key}
                        label={type.label}
                        description={type.description}
                        checked={deadlineTypes[type.key]}
                        onCheckedChange={(value) => handleDeadlineTypeToggle(type.key, value)}
                        disabled={isDisabled}
                      />
                    );
                  })}
                </div>
              )}
            </div>

            {FIRM_DAY_EMAIL_ON ? (
              <div className="ml-2 border-l border-border pl-4">
                <ChoiceRow<StatusWhen>
                  label={MAIL_KINDS.updates.name}
                  labelClassName="block text-sm font-medium"
                  options={STATUS_WHEN_OPTIONS}
                  value={!statusUpdates ? "off" : statusDaily ? "daily" : "now"}
                  onChange={handleStatusWhen}
                  disabled={!emailEnabled}
                />
                <p className="mt-1.5 text-sm text-muted-foreground">{keepWhole(MAIL_KINDS.updates.what)}</p>
              </div>
            ) : (
              <ToggleRow
                id="email-status-updates"
                label={MAIL_KINDS.updates.name}
                description={MAIL_KINDS.updates.what}
                checked={statusUpdates}
                onCheckedChange={(value) => handleToggle("emailStatusUpdates", value, setStatusUpdates)}
                disabled={!emailEnabled}
                indented
              />
            )}

            {!waitingSide && clientDatesOpen ? (
              <ToggleRow
                id="email-client-dates"
                label="Dates your clients suggest"
                description="When a client you share a case with suggests a date that’s missing from it. One email a day for each case at most."
                checked={clientDates}
                onCheckedChange={(value) => handleToggle("emailClientDates", value, setClientDates)}
                disabled={!emailEnabled}
                indented
              />
            ) : null}

            {clientAsksShown ? (
              <ToggleRow
                id="email-client-asks"
                label="Requests from your law firm"
                description="When a law firm that shares a case with you asks for something. One email a day for each case at most."
                checked={clientAsks}
                onCheckedChange={(value) => handleToggle("emailClientAsks", value, setClientAsks)}
                disabled={!emailEnabled}
                indented
              />
            ) : null}

            <ToggleRow
              id="email-weekly-digest"
              label={MAIL_KINDS.digest.name}
              description={`On ${MAIL_KINDS.digest.when}, ${lowerFirst(MAIL_KINDS.digest.what)}`}
              checked={weeklyDigest}
              onCheckedChange={handleWeeklyDigestToggle}
              disabled={!emailEnabled}
              indented
            />{" "}
            {/* A waiting person is asked beside the employers they follow (MyWatchesWidget). */}
            {!waitingSide && emailEnabled && weeklyDigest ? <SavedFactAsk uses={["employerWeek"]} className="ml-6" /> : null}
          </div>
        </div>

      </SettingsCard>

      <SettingsCard boxed title="Your cases on DOL">
        {/* DOL live-status watch for saved cases */}
        <div>
          <div className="flex items-center justify-between gap-4">
            <div className="flex-1 space-y-0.5">
              <Label id={switchLabelId("watch-saved-cases")} htmlFor="watch-saved-cases" className="text-sm font-medium">
                Watch saved cases on DOL
              </Label>
              <SwitchNote id="watch-saved-cases">
                {waitingSide
                  ? "Check DOL's record for each of your cases with a DOL case number, and show its status on your road. An email comes only when case updates above are on."
                  : "Check DOL for each saved case that has a case number, and flag it when its status changes. DOL’s status shows on the case, and it never changes the stage you set. An email is sent only when status updates above are on."}
              </SwitchNote>
            </div>
            <Switch
              id="watch-saved-cases"
              {...switchNaming("watch-saved-cases")}
              checked={watchSaved}
              onCheckedChange={(value) => handleToggle("watchSavedCases", value, setWatchSaved)}
            />
          </div>
        </div>

      </SettingsCard>

      {/* Reminder Settings Section */}
      <SettingsCard boxed title="Reminder settings" description="Configure when you receive deadline reminders">
        <div className="space-y-4">
          <div>
            <Label className="text-sm font-medium text-foreground">Remind me before deadlines</Label>
            <p className="text-sm text-muted-foreground mt-0.5 mb-3">
              Select which days before a deadline you want to receive reminders
            </p>
            <div className="flex flex-wrap gap-4">
              {REMINDER_OPTIONS.map((day) => (
                <label key={day} className="flex items-center gap-2 cursor-pointer">
                  <Checkbox
                    checked={reminderDays.includes(day)}
                    onCheckedChange={(checked) => handleReminderDayChange(day, checked as boolean)}
                  />
                  <span className="text-sm">{day} {day === 1 ? "day" : "days"}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="border-t border-border pt-4">
            <Label htmlFor="urgent-deadline-days" className="text-sm font-medium text-foreground">
              When a deadline is urgent
            </Label>
            <p className="text-sm text-muted-foreground mt-0.5 mb-3">
              Mark a deadline urgent when it’s this many days away or fewer
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="icon"
                onClick={() => handleUrgentDaysChange(urgentDays - 1)}
                disabled={urgentDays <= MIN_URGENT_DAYS || isUpdatingUrgentDays}
                loading={isUpdatingUrgentDays}
                aria-label="One day fewer"
              >
                <MinusIcon className="size-4" aria-hidden="true" />
              </Button>
              <Input
                id="urgent-deadline-days"
              placeholder="7"
                type="number"
                min={MIN_URGENT_DAYS}
                max={MAX_URGENT_DAYS}
                value={urgentDays}
                onChange={(e) => handleUrgentDaysChange(parseInt(e.target.value, 10))}
                className="h-11 w-16 text-center"
                disabled={isUpdatingUrgentDays}
              />
              <Button
                variant="outline"
                size="icon"
                onClick={() => handleUrgentDaysChange(urgentDays + 1)}
                disabled={urgentDays >= MAX_URGENT_DAYS || isUpdatingUrgentDays}
                loading={isUpdatingUrgentDays}
                aria-label="One day more"
              >
                <PlusIcon className="size-4" aria-hidden="true" />
              </Button>
              <span className="text-sm text-muted-foreground">days</span>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">Urgent deadlines bypass quiet hours.</p>
          </div>
        </div>
      </SettingsCard>
      {/* Push Notifications Section */}
      <SettingsCard
        boxed
        title="Push notifications"
        description="Receive notifications directly in your browser"
        headerRight={<PushStatusBadge status={pushStatus} enabled={pushEnabled} />}
      >
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div className="flex-1 space-y-0.5">
              {/* The card's own title and line already say what this is; the switch says whether it's on here. */}
              <Label
                htmlFor="push-notifications-enabled"
                className={cn("text-sm font-medium", (!pushStatus?.supported || isUpdatingPush) && "text-muted-foreground")}
              >
                Push notifications in this browser
              </Label>
            </div>
            <Switch
              id="push-notifications-enabled"
              checked={pushEnabled && pushStatus?.subscribed === true}
              onCheckedChange={handlePushToggle}
              disabled={!pushStatus?.supported || pushStatus?.permission === "denied" || isUpdatingPush}
            />
          </div>

          <WarningBanner visible={pushStatus?.permission === "denied"}>
            Push notifications are blocked. Enable them in your browser settings.
          </WarningBanner>

          <WarningBanner visible={pushStatus?.supported === false} variant="muted">
            {needsHomeScreen
              ? "On an iPhone or iPad, notifications work only once PERM Tracker is on your home screen. Add it at the foot of this page, then open it from there."
              : "Push notifications aren’t supported in this browser. Try using Chrome, Firefox, or Edge."}
          </WarningBanner>
        </div>

        {pushStatus?.supported ? (
          <>
            <div className="border-t border-border pt-5">
              <QuietPushRow />
            </div>
            <div className="border-t border-border pt-5">
              <PageBrowserAlertsRow />
            </div>
          </>
        ) : null}

        {TELEGRAM_ON ? (
          <div className="space-y-0.5 border-t border-border pt-5">
            <p className="text-sm font-medium text-foreground">Telegram alerts</p>{" "}
            <p className="text-sm text-muted-foreground">{TELEGRAM_STOP_LINE}</p>{" "}
            <TelegramAccountRow />
          </div>
        ) : null}
      </SettingsCard>

      <MailSubscriptionsCard email={userEmail} />

      <SettingsCard boxed title="News from PERM Tracker">
        {/* Marketing / Product Updates */}
        <div>
          <div className="flex items-center justify-between gap-4">
            <div className="flex-1 space-y-0.5">
              <Label id={switchLabelId("marketing-updates")} htmlFor="marketing-updates" className="text-sm font-medium">
                Product updates and announcements
              </Label>
              <SwitchNote id="marketing-updates">Occasional emails about new features and improvements</SwitchNote>
            </div>
            {marketingLoading ? (
              <CircleNotchIcon className="size-4 animate-spin text-muted-foreground" aria-label="Loading" />
            ) : marketingSubscribed === null ? (
              <span className="text-sm text-muted-foreground">Not available</span>
            ) : (
              <Switch
                id="marketing-updates"
                {...switchNaming("marketing-updates")}
                checked={marketingSubscribed}
                onCheckedChange={handleMarketingToggle}
              />
            )}
          </div>
        </div>

      </SettingsCard>

      <SettingsCard boxed title="Send a test">
        <div>
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className="text-sm font-medium text-foreground">Test email</p>{" "}
              <p className="text-sm text-muted-foreground">
                Send a test email to <span data-private>{userEmail}</span>
              </p>
            </div>
            <TestButton
              onClick={handleSendTestEmail}
              disabled={isSendingTestEmail || !emailEnabled}
              loading={isSendingTestEmail}
              justSent={justSentTestEmail}
              label="Send test"
            />
          </div>
        </div>
        <div className="border-t border-border pt-5">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className="text-sm font-medium text-foreground">Test push notification</p>{" "}
              <p className="text-sm text-muted-foreground">Send a test notification to this browser</p>
            </div>
            <TestButton
              onClick={handleSendTestPush}
              disabled={isSendingTestPush || !pushEnabled || !pushStatus?.subscribed}
              loading={isSendingTestPush}
              justSent={justSentTestPush}
              label="Send test"
            />
          </div>
        </div>

      </SettingsCard>

      {/* The app on this device: the browser's own install prompt or its steps (the /app page's box). On an
          iPhone it comes before push, which iOS delivers only to a site on the home screen. */}
      <SettingsCard boxed title="On your home screen" description="Add PERM Tracker to this device, so it opens like an app">
        <InstallPanel where="settings" />
      </SettingsCard>

    </div>
  );
}
