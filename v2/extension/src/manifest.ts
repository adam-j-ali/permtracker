/**
 * The extension's manifest, built from the site table so the pages the
 * content script runs on can't drift from the selectors that read them.
 *
 * Permissions are the fewest that work, because store review weighs each:
 * `storage` (a session cache of answers, and a signed-in browser's token),
 * `activeTab` and `scripting` (read a posting on any other site, only when
 * "Check the employer on this page" is clicked), and `identity` (Chrome's own
 * sign-in window, for signing in with the site's sign-in), and `contextMenus`
 * (one right-click item that looks up a selected number). The one host
 * permission is permtracker.app, for every lookup. The job sites appear only
 * as content-script matches.
 */
import { SITES } from "./extract";
import { USCIS_BACKGROUND_READING, USCIS_MATCH, USCIS_READING_ENABLED } from "./uscis/flags";
import { VISA_HOST, VISA_STATUS_READING } from "./visa/flags";

export const EXTENSION_VERSION = "2.3.0";
export const EXTENSION_NAME = "PERM Tracker: Case Status and Visa Sponsor Check";
/** The store's short description: at most 132 characters. */
export const EXTENSION_SUMMARY =
  "Look up PERM, wage, H-1B and USCIS receipt cases and the visa bulletin, follow your cases, and see a job posting's sponsor record.";

export const ICON_SIZES = [16, 32, 48, 128] as const;

export const PERMISSIONS = ["storage", "activeTab", "scripting", "identity", "contextMenus"] as const;

/**
 * Reading the person's USCIS account, only when its switch is on (uscis/flags.ts): `alarms` for the six-hourly
 * check (and, with reading while the tab is closed, the ten-minute one), and the account's site as an OPTIONAL host
 * permission, asked for when the person turns reading on and never at install. A visa status that couldn't be saved is
 * tried again on an alarm too (visa/control.ts).
 */
export const USCIS_PERMISSIONS = USCIS_READING_ENABLED || VISA_STATUS_READING ? (["alarms"] as const) : ([] as const);
export const OPTIONAL_HOSTS = [
  ...(USCIS_READING_ENABLED ? [USCIS_MATCH] : []),
  // State's visa status page, the same way: asked for when the person turns that reading on (visa/flags.ts).
  ...(VISA_STATUS_READING ? [VISA_HOST] : []),
];
/**
 * Reading while the tab is closed, only in a build that carries it: `notifications`, for the one notice that USCIS
 * signed the person out. OPTIONAL, asked for in the click that ticks its consent line: as a required permission it
 * would show Chrome's "Display notifications" warning at install and switch the extension off for everyone who has
 * it until they accept.
 */
export const OPTIONAL_PERMISSIONS = USCIS_READING_ENABLED && USCIS_BACKGROUND_READING ? ["notifications"] : [];

/** The scripts the build bundles, by entry name; the account-page pair only when reading is switched on. */
export const BUNDLES = ["background", "content", "popup", ...(USCIS_READING_ENABLED ? ["uscis-main", "uscis-relay"] : []), ...(VISA_STATUS_READING ? ["visa-page"] : [])];

export function buildManifest(): Record<string, unknown> {
  const icons = Object.fromEntries(ICON_SIZES.map((n) => [String(n), `icons/icon-${n}.png`]));
  return {
    manifest_version: 3,
    name: EXTENSION_NAME,
    short_name: "PERM Tracker",
    version: EXTENSION_VERSION,
    description: EXTENSION_SUMMARY,
    homepage_url: "https://permtracker.app/extension",
    minimum_chrome_version: "116",
    icons,
    action: { default_title: "PERM Tracker", default_icon: icons, default_popup: "popup.html" },
    background: { service_worker: "background.js" },
    content_scripts: [
      {
        matches: SITES.flatMap((s) => s.matches),
        js: ["content.js"],
        run_at: "document_idle",
      },
    ],
    permissions: [...PERMISSIONS, ...USCIS_PERMISSIONS],
    host_permissions: ["https://permtracker.app/*"],
    ...(OPTIONAL_PERMISSIONS.length > 0 ? { optional_permissions: OPTIONAL_PERMISSIONS } : {}),
    ...(OPTIONAL_HOSTS.length > 0 ? { optional_host_permissions: OPTIONAL_HOSTS } : {}),
  };
}
