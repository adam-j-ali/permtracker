import type { Page } from "@playwright/test";

import { calculatePWDExpiration } from "../../convex/lib/perm/calculators/pwd";
import { expect, test } from "./fixtures";

/**
 * A signed-in person makes a case, changes a date on it, and finds the new date on the calendar and the change in the
 * bell. It writes, so it runs only against a server on this computer whose Convex is a development one, signed in as
 * that deployment's test account (DEV_TEST_EMAIL, DEV_TEST_PASSWORD), and deletes the case it made. Everywhere else,
 * the live site's morning run included, it's skipped.
 */
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const EMAIL = process.env.DEV_TEST_EMAIL ?? "";
const PASSWORD = process.env.DEV_TEST_PASSWORD ?? "";
const LOCAL = ["localhost", "127.0.0.1"].includes(new URL(BASE).hostname);

test.skip(!LOCAL || !EMAIL.endsWith(".test") || !PASSWORD, "Needs a local server on the development Convex and its .test account");

test.describe.configure({ timeout: 240_000 });

const WAIT = { timeout: 60_000 };
const CASE_PAGE = /\/cases\/(?!new)[^/]+$/;

/** The day `days` from today, by this computer's calendar, as the date box holds it. */
function dayFromNow(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

const daysUntil = (iso: string) => Math.round((Date.parse(iso) - Date.parse(dayFromNow(0))) / 86_400_000);

async function signIn(page: Page) {
  await page.goto("/login", { waitUntil: "load" });
  await expect(page.locator("#email")).toBeEditable(WAIT);
  // The form's own script has to be on the page before it's sent, or the browser submits it as plain HTML.
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.fill("#email", EMAIL);
  await page.fill("#password", PASSWORD);
  await page.locator('form button[type="submit"]').first().click();
  await expect(page).not.toHaveURL(/\/login/, WAIT);
}

/** Set one of the wage request's dates on the case's own page. */
async function setDate(page: Page, casePath: string, label: string, day: string) {
  await page.goto(casePath);
  const tile = page.getByRole("button", { name: new RegExp(label) }).first();
  // A step that's done folds its dates under Details.
  const details = page.getByRole("button", { name: "Details" }).first();
  await expect(tile.or(details).first()).toBeVisible(WAIT);
  if (!(await tile.isVisible())) await details.click();
  await tile.click();
  const box = page.locator('form input[type="date"]').first();
  await box.fill(day);
  await box.locator("xpath=ancestor::form[1]").getByRole("button", { name: "Save", exact: true }).click();
  await expect(box).toBeHidden(WAIT);
}

let made: string | null = null;

test.afterEach(async ({ page }) => {
  if (!made) return;
  await page.goto(made);
  await page.getByRole("button", { name: "Delete case" }).first().click(WAIT);
  await page.getByRole("dialog").getByRole("button", { name: "Delete case" }).click();
  await expect(page).not.toHaveURL(new RegExp(made), WAIT);
  made = null;
});

test("a new case, an edited date, the calendar and the bell", async ({ page }) => {
  page.setDefaultTimeout(60_000);
  await signIn(page);

  // The account already has a road, so the case this makes, and deletes, is a second one of the person's own.
  await page.goto("/cases/new");
  await page.getByRole("button", { name: "Start from your dates" }).click(WAIT);
  await page.getByRole("button", { name: "A new case of my own" }).click(WAIT);
  await expect(page).toHaveURL(CASE_PAGE, WAIT);
  const mine = new URL(page.url()).pathname;
  made = mine;
  await page.getByRole("button", { name: "A green card through a job" }).click(WAIT);
  await expect(page.getByRole("button", { name: /Determined/ })).toBeVisible(WAIT);

  // The wage determination's day sets the day it expires; changing it has to move that day.
  await setDate(page, mine, "Filed", dayFromNow(-200));
  await setDate(page, mine, "Determined", dayFromNow(-3));
  await setDate(page, mine, "Determined", dayFromNow(-1));
  const expires = calculatePWDExpiration(dayFromNow(-1));

  await page.goto("/calendar");
  await page.getByRole("button", { name: "Every deadline on the calendar" }).click(WAIT);
  const [year, month] = expires.split("-").map(Number) as [number, number];
  const name = new Date(year, month - 1, 1).toLocaleDateString("en-US", { month: "long" });
  await page.getByRole("heading", { level: 2 }).getByRole("button").first().click(WAIT);
  if (year > new Date().getFullYear()) await page.getByRole("button", { name: "Next year" }).click();
  await page.getByRole("button", { name: `${name} ${year}` }).click();
  await expect(page.locator(`a[href="${mine}"][aria-label$=", In ${daysUntil(expires)} days"]`).first()).toBeVisible(WAIT);

  await page.getByRole("button", { name: /unread notifications?$|^Notifications$/ }).click();
  const bell = page.getByRole("menu");
  await expect(bell.getByText("Your changes to your case were saved.").first()).toBeVisible(WAIT);
});
