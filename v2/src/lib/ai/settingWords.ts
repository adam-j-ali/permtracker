/** An account's settings in the words Settings uses, for a change's card and for what the assistant reads back: an answer never shows a field's name. */
import type { Doc } from '@convex/_generated/dataModel';
import { calendarPreferencesOf } from '@convex/lib/calendarTypes';
import { urgentDays } from '@convex/lib/notificationHelpers';

export const SETTING_WORDS: Record<string, string> = {
  emailNotificationsEnabled: 'Email notifications',
  pushNotificationsEnabled: 'Browser notifications',
  emailDeadlineReminders: 'Deadline reminder emails',
  calendarSyncEnabled: 'Calendar sync for the account',
  calendarSyncPwd: 'Calendar: PWD deadlines',
  calendarSyncEta9089: 'Calendar: ETA 9089 deadlines',
  calendarSyncI140: 'Calendar: I-140 filing deadline',
  calendarSyncRfe: 'Calendar: RFE response deadline',
  calendarSyncRfi: 'Calendar: RFI response deadline',
  calendarSyncRecruitment: 'Calendar: recruitment deadlines',
  calendarSyncFilingWindow: 'Calendar: ETA 9089 filing window',
  calendarSyncBiometrics: 'Calendar: biometrics appointments',
  calendarSyncInterviews: 'Calendar: interviews',
  calendarSyncWorkVisa: 'Calendar: H-1B and H-2 dates',
  calendarSyncEadAp: 'Calendar: work permit and travel document',
  googleCalendarConnected: 'Google Calendar connected',
  privacyModeEnabled: 'Screen sharing mask',
  darkModeEnabled: 'Dark mode',
  timezone: 'Time zone',
  urgentDeadlineDays: 'Days that count as urgent',
  reminderDaysBefore: 'Reminder days before a deadline',
  quietHoursEnabled: 'Quiet hours',
  quietHoursStart: 'Quiet hours start',
  quietHoursEnd: 'Quiet hours end',
};

export function settingValue(v: unknown): string {
  if (typeof v === 'boolean') return v ? 'on' : 'off';
  if (Array.isArray(v)) return v.join(', ');
  return String(v);
}

type Profile = Partial<Doc<'userProfiles'>>;

const GROUPS = {
  notifications: (p: Profile) => ({
    emailNotificationsEnabled: p.emailNotificationsEnabled,
    pushNotificationsEnabled: p.pushNotificationsEnabled,
    emailDeadlineReminders: p.emailDeadlineReminders,
    reminderDaysBefore: p.reminderDaysBefore,
    urgentDeadlineDays: urgentDays(p),
    quietHoursEnabled: p.quietHoursEnabled,
    ...(p.quietHoursEnabled ? { quietHoursStart: p.quietHoursStart, quietHoursEnd: p.quietHoursEnd } : {}),
  }),
  // The court hearings', the N-400's and OPT's switches are left out: the assistant never reads those cases.
  calendar: (p: Profile) => {
    const { calendarSyncHearings: _hearings, calendarSyncN400: _n400, calendarSyncOpt: _opt, ...shown } = calendarPreferencesOf(p);
    return { googleCalendarConnected: p.googleCalendarConnected === true, ...shown };
  },
  preferences: (p: Profile) => ({ darkModeEnabled: p.darkModeEnabled, privacyModeEnabled: p.privacyModeEnabled === true, timezone: p.timezone }),
} as const;

export type SettingsGroup = keyof typeof GROUPS;

/** One group of settings, or every one: each by its name in Settings, "on", "off" or its value. One never set is left out. */
export function settingsInWords(profile: Profile, group: SettingsGroup | 'all'): Record<string, string> {
  const wanted = group === 'all' ? (Object.keys(GROUPS) as SettingsGroup[]) : [group];
  return Object.fromEntries(
    wanted.flatMap((g) =>
      Object.entries(GROUPS[g](profile)).flatMap(([field, value]) => (value === undefined || value === null || !SETTING_WORDS[field] ? [] : [[SETTING_WORDS[field], settingValue(value)]])),
    ),
  );
}
