/**
 * The Privacy Policy's line for reading State's visa status page. The build switch (flags.ts VISA_STATUS_READING) goes
 * on only once the policy carries it word for word (src/lib/__tests__/policy-covers-switches.test.ts).
 */
export const VISA_READING_PRIVACY_LINE =
  "If you turn on visa status reading in our Chrome extension, it reads the result on the State Department's visa status page (ceac.state.gov) when you check it yourself in that browser: the status, the days the page says your case was created and last updated, which kind of visa it is and, when it's a National Visa Center case number, the number. We use the number only to find the saved case that holds it and don't keep it from the page. It never reads what you type there, your name, your passport number or the message under your status, and it never checks the page for you. If that page shows a status we don't know, or a result it can't read, it tells us only that this happened, with none of the page's words and no case.";
