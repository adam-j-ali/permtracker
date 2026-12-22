# Chrome Web Store listing: PERM Tracker: Case Status and Visa Sponsor Check

Everything the Chrome Web Store's developer console asks for, in the order its
forms ask. The upload is `extension/permtracker-extension-<version>.zip`, made by
`pnpm build:extension` from `v2/`.

## Store listing

**Name** (from the manifest): PERM Tracker: Case Status and Visa Sponsor Check

**Short description** (from the manifest, 130 of 132 characters):

> Look up PERM, wage, H-1B and USCIS receipt cases and the visa bulletin, follow your cases, and see a job posting's sponsor record.

**Detailed description:**

> PERM Tracker in your toolbar. Look up a green card or work visa case, follow your own, and check a job posting's sponsor without leaving the page.
>
> Look it up from the toolbar:
> - A PERM case, a prevailing wage request, an LCA or H-1B filing, or an H-2A, H-2B or CW-1 case, by its DOL case number
> - A USCIS receipt: what the number itself says, how cases in its receipt block are moving, and a link to its last status in PERM Tracker's sample
> - A receipt block, such as IOE09123
> - An employer's PERM and H-1B sponsorship record
> - A visa bulletin line, such as EB-2 for India: this month's dates and how they moved
>
> Each answer says when it's from and links to its page on permtracker.app.
>
> Sign in with your PERM Tracker account, the way you sign in on the site (Google, a password or an emailed code):
> - Waiting on your own case? See its status, your USCIS receipts with their last status in our sample, your visa bulletin line and your next step.
> - An attorney, paralegal or employer? See your cases with each one's next deadline.
> - Watch a case or a receipt by email, turn a saved case's DOL watch on or off, and stop any alert.
> - Choose to have the extension read your own USCIS account. When you open your account in this browser, it reads the case information your account page already received, takes out your name, A-Number, date of birth and address in your browser, and saves your receipt numbers, forms, statuses and their dates to your PERM Tracker cases, so you get an email when USCIS changes one. It never sees your password, never signs in for you, and you can turn it off or delete what it saved at any time. USCIS's account terms say you won't use a third-party tool to reach your account, so it's your choice, and it's off until you turn it on.
>
> On a job posting on the major job sites, a panel shows the employer's record from the U.S. Department of Labor's files: PERM cases and the share certified, cases waiting at DOL now, the newest PERM filing and H-1B applications. When the posting says it won't sponsor, or asks for U.S. citizens, the panel quotes it. On any other job page, including most company career sites, open the popup and choose Check the employer on this page. It reads a job open in Google's job results the same way, only on that click, and never while you search.
>
> When a posting's name doesn't match a company exactly, the panel says "possible match" and shows the name it matched. When there's no record, it says so plainly. A company can file under a different legal name, so no record doesn't always mean no sponsorship.
>
> Private by design: only what you type, a posting's employer when you ask, and your own USCIS account's case information once you turn reading on, goes to permtracker.app. No analytics, no ads, no third parties. The details are at permtracker.app/extension#privacy.
>
> PERM Tracker is a free site that publishes DOL's PERM, prevailing wage and H-1B records, and follows the green card past PERM: USCIS receipts, the visa bulletin and the consulates. It's not affiliated with the U.S. government, and nothing here is legal advice.

**Category:** Productivity

**Language:** English

**Homepage URL:** https://permtracker.app/extension

**Support URL:** https://permtracker.app/contact

**Screenshots:** the five `extension/store/cws-screenshot-*.png` files below, 1280x800, in that order.

## Images

Made by `node extension/store/build.mjs` (add `--fetch` to ask the live lookup again first, `--site` for the
Product Hunt pages of the site), run through `~/.claude/skills/site-forge/scripts/solo-headless.sh`. The panel in
screenshots 1 to 3 is the extension's own code (`src/panel.ts`, `src/model.ts`, `src/api.ts`, bundled into the page)
showing a real answer from `GET https://permtracker.app/v1/lookup/employer`, saved in `extension/store/data/`
(fetched Nov 29 2026, 6:25 PM EST). The posting beneath is a plain page made for the picture, labelled "Example job
posting", copying no job site's layout or branding. Screenshots 4 and 5 are the popup's own page (`src/popup.html`,
`popup.css`) drawn by its own code (`src/view.ts`, `src/answers.ts`, `src/account.ts`), cut where Chrome cuts a popup,
at 600 pixels: the first shows the same saved employer answer, the second a sample account with made-up employers and
the site's own example receipt number (IOE0000000000, never a real case), and the picture says it's a sample. Remake them when the panel,
the popup or the numbers change. The site's /extension page shows screenshots 4 and 5 as
`public/images/extension/popup-lookup.webp` and `popup-cases.webp`.

| File | Size | Shows |
|---|---|---|
| `store/cws-screenshot-1-record.png` | 1280x800 | The panel on an example posting for Microsoft Corporation: 6,914 PERM cases published, 99% certified, 598 waiting at DOL, newest filing Sep 16 2026, 110,880 H-1B LCAs (DOL's files back to FY2008) |
| `store/cws-screenshot-2-possible-match.png` | 1280x800 | A posting that says "Amazon": the panel says "Possible match: Amazon.com Services LLC" and asks the reader to check it's the same company (2,558 PERM cases published, 150 waiting at DOL, newest filing Nov 25 2026) |
| `store/cws-screenshot-3-no-record.png` | 1280x800 | A posting for a made-up company: no PERM or H-1B record, and that a company may file under its legal name |
| `store/cws-screenshot-4-popup-lookup.png` | 1280x800 | The toolbar popup, "Every lookup, from your toolbar": Microsoft Corporation typed in the box and its record |
| `store/cws-screenshot-5-popup-cases.png` | 1280x800 | The popup signed in, "Your cases, signed in": a sample account's I-485 with an evidence request due in 5 days, its receipt's status and its EB-2 India line, then an I-140 with its filing deadline |
| `store/cws-promo-small-440x280.png` | 440x280 | Small promo tile: the name and the drawing below |
| `store/cws-promo-marquee-1400x560.png` | 1400x560 | Marquee promo tile: the name, one line ("Look up any case or receipt, follow your own, and see a posting's sponsor record.") and the drawing |

The drawing in both tiles is a job posting on a clipboard with a green record card lifted beside it, in the site's
own isometric family (grey with the site's lime, `scripts/spot-pictures/kit`).

## Product Hunt

The listing (producthunt.com/products/perm-tracker) takes a 240x240 thumbnail and gallery images at 1270x760.

| File | Size | Shows |
|---|---|---|
| `store/ph-thumbnail-240.png` | 240x240 | The brand mark, as `public/icon.svg` draws it, square |
| `store/ph-gallery-1-case-lookup.png` | 1270x760 | A case lookup answering: a case in analyst review, its place in DOL's line and an estimated decision date, captured Oct 26 2026. The live case page answers a script with a browser check, so retake it from the dev server on production data: `node extension/store/build.mjs --site --base http://localhost:3000` |
| `store/ph-gallery-2-employer.png` | 1270x760 | Microsoft Corporation's employer page on permtracker.app, captured Oct 21 2026 |
| `store/ph-gallery-3-extension.png` | 1270x760 | The extension's panel on an example posting, as in the first screenshot |
| `store/ph-gallery-4-dashboard.png` | 1270x760 | The signed-in dashboard's deadlines for a sample account with made-up employers, captured Oct 26 2026 |

## Privacy practices

**Single purpose:**

> Show PERM Tracker's U.S. green card and work visa case records: lookups from the toolbar, the user's own saved cases on PERM Tracker, what the user's own USCIS online account shows when they choose to have it read, and the sponsorship record of the employer on a job posting the user is viewing.

**Permission justifications:**

| Permission | Justification |
|---|---|
| `storage` | Keeps each employer answer in session storage for six hours, so going back to a posting doesn't ask again. It's cleared when the browser closes. Once the user signs in, keeps this browser's PERM Tracker sign-in token in the extension's own storage until they sign out. |
| `contextMenus` | Adds one item to the right-click menu of selected text. It opens permtracker.app's page for a selected case number, receipt or receipt block; any other text opens the case lookup empty, and isn't sent. |
| `activeTab` | When the user chooses "Check the employer on this page" in the popup, lets the extension read that one page's posting, once. On a Google search page it reads only the employer line of the job open in Google's job results. The extension has no access to Google otherwise and never runs there while the user searches. |
| `scripting` | Injects the panel's script into that page after the click. Nothing runs on other sites without it. |
| `identity` | Opens Chrome's own sign-in window (`chrome.identity.launchWebAuthFlow`) at permtracker.app when the user chooses Sign in, so they sign in to PERM Tracker the way they do on the site. It reads nothing from the user's Google account or Chrome profile. |
| Host permission `https://permtracker.app/*` | The one server the extension asks, for every lookup and for the signed-in user's own cases. |
| Optional host permission `https://my.uscis.gov/*` | Asked for only when the user ticks the consent line and chooses Turn on, never at install. Lets the extension read the case information the user's own USCIS account page receives, and repeat that page's own requests when the user opens their account, or within two hours of their own visit, no more than once every four hours. It never signs in, never sees a password or a sign-in code, and stops at any sign-in page or check. Turning reading off removes it. |
| `alarms` | Wakes the extension every six hours to see whether the user's saved USCIS details are over a week old, for a reminder on the toolbar badge that the user can turn off. Never a system notification. |
| Content script matches (LinkedIn, Indeed, Glassdoor, Handshake, Wellfound, Dice) | Reads the employer's name on job postings on these six job sites, and what the posting's text says about visa sponsorship (read on the page, never sent). LinkedIn is matched whole because it opens a posting from the feed without loading a new page. On any page of these sites that isn't a posting the script reads nothing. |

**Remote code:** No. Every script the extension runs is in the package.

**Data usage** (the form's checkboxes):

- **Personally identifiable information: Yes.** Signed in, the popup shows the account's email address and its saved cases (employer, job title, the firm's own name for the person, case and receipt numbers), read from permtracker.app and shown only to that user. With USCIS account reading turned on, the receipt numbers from the user's own USCIS account too. The user's name, A-Number, date of birth, address, email, phone and other identifying numbers are removed in the browser before anything is sent.
- Health information: No
- Financial and payment information: No
- **Authentication information: Yes.** A sign-in token for the user's PERM Tracker account, made when they sign in on permtracker.app, kept in the extension's storage and sent only to permtracker.app. permtracker.app keeps only its fingerprint (its SHA-256 hash), the extension it went to and when it stops, until the user signs out or 180 days pass. Never a password. The extension never reads, stores or sends a USCIS password, a Login.gov code or USCIS's own session.
- Personal communications: No
- Location: No
- Web history: No
- User activity: No
- **Website content: Yes.** The employer's name printed on the job posting, sent to permtracker.app to look up its record. The posting's text is read on the page for what it says about sponsorship and never sent. With USCIS account reading turned on, the case information the user's own USCIS account page receives (receipt numbers, forms, statuses and the dates of their updates), sent to permtracker.app only after the user turns reading on.

Certifications (all true):

- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

**Privacy policy URL:** https://permtracker.app/extension#privacy

## USCIS account reading

Reading a person's own USCIS account is in the package (`extension/src/uscis/flags.ts` `USCIS_READING_ENABLED`, on
since the Privacy Policy carried its line on Nov 29 2026). Convex's `USCIS_ACCOUNT_READING` must be "on" too, or
every save is refused, and each person turns it on themselves in the popup. The answers above include it.

Reading while the tab is closed (`USCIS_BACKGROUND_READING`, `extension/src/uscis/keepReading.ts`) is built but
switched off, and none of it is in a package built while it's off: not its permission, not its switch. The next
section is what changes when it goes on.

## When reading while the tab is closed is switched on

It goes on in the same release as its Privacy Policy line (`extension/PRIVACY-CHANGE-DRAFT.md`). Then, before the
next upload:

**Permission justifications** (replace the `alarms` row, add the `notifications` row, and extend the my.uscis.gov row):

| Permission | Justification |
|---|---|
| `alarms` | Wakes the extension every six hours to see whether the user's saved USCIS details are over a week old, for a reminder on the toolbar badge that the user can turn off. Only when the user ticks the line for "Keep reading while the tab is closed" and leaves its switch on, also wakes it every 10 minutes to read the user's own USCIS account, as described for the optional host permission below. |
| Optional permission `notifications` | Asked for only in the click that ticks the line for "Keep reading while the tab is closed", never at install, and given back when the user unticks it or turns reading off. Shows one notification when USCIS has signed the user out, asking them to sign in again, with a button that opens my.uscis.gov. Never more than one for the same sign-out, and never for anything else. |
| Optional host permission `https://my.uscis.gov/*` | (add at the end) With "Keep reading while the tab is closed" on, repeats one of the account page's own requests every 10 minutes and all of them once an hour, with the user's own browser session, which keeps that session signed in. It still never signs in, never sees a password or a sign-in code, and never reads or stores a cookie. When USCIS answers that the session has ended, it stops until the user next opens their account signed in. |

**Detailed description** (add to the USCIS account bullet):

> If you also tick "Keep reading while the tab is closed", it reads your account every 10 minutes while Chrome is
> open, which keeps you signed in to USCIS, and tells you when USCIS signs you out. USCIS's terms may not allow that,
> so it's a separate choice, off until you tick it.

**Data usage:** no checkbox changes. What's read and sent is the same case information, scrubbed the same way. The
site also learns whether the switch is on and whether the user's USCIS session answered signed in at the last check.

**Reviewer notes** (add): "With USCIS account reading on, the My cases tab shows a switch, Keep reading while the
tab is closed, under its own consent line. Ticking the line asks Chrome for notifications. Testing it needs a USCIS
online account."

## When a typed receipt's status is switched on

A signed-in popup answering a typed receipt's last status from PERM Tracker's sample ships switched off
(`extension/src/typedReceipt.ts` `TYPED_RECEIPT_STATUS_ENABLED`), until the owner approves its line on
/extension#privacy. None of this applies to a package built while it's off. Once it's on, these change before the
next upload.

**Detailed description** (the receipt line in "Look it up from the toolbar" becomes):

> - A USCIS receipt: what the number itself says, how cases in its receipt block are moving, and, once you sign in, its last status in PERM Tracker's sample

**Data usage:** no answer changes. The receipt number was already sent when typed, and the sign-in token already
rides on a signed-in browser's requests. The site counts each account's receipt lookups for 24 hours, to hold it to
50 a day.

**Reviewer notes** (add): "Signed in, type a USCIS receipt in the popup to see its last status in our sample. Signed
out, the popup links to the receipt page instead."

## Notes for the reviewer

> To test the lookups: install, click the PERM Tracker button in the toolbar, and type a PERM case number (for example G-100-26226-170644), a USCIS receipt (for example EAC3512345678), an employer (for example Google) or choose a visa bulletin line. They need no account.
>
> To test the job-posting panel: open any LinkedIn, Indeed or Dice job posting. A panel appears at the bottom right with the employer's record. On a Greenhouse or Lever posting, or a job open in Google's job results (search "software engineer jobs" on google.com and open one), open the popup and choose Check the employer on this page.
>
> To test sign-in: open the popup, choose My cases, then Sign in with PERM Tracker, and sign in with the test account below. Chrome's sign-in window opens permtracker.app, which asks for a yes before connecting the extension.
>
> USCIS account reading is off until the user turns it on in the popup's My cases tab. Testing it needs a USCIS online account.
>
> Test account: (the owner fills this in: an account with a sample case, never a real person's)

## Before the first upload (the owner)

1. A Chrome Web Store developer account: https://chrome.google.com/webstore/devconsole, a one-time US$5 registration fee, signed in with the Google account that should own the listing.
2. Publisher name: **PERM Tracker**, never a person's name.
3. The trader question (EU Digital Services Act): Asolys LLC, doing business as PERM Tracker, offers this free, but the form still asks whether you act as a trader. That answer, and the contact details a trader must show, are yours to give.
4. Upload the zip as a draft (no submit yet) and copy the item's ID from the dashboard: 32 letters, a to p.
5. Add that ID to Convex's `EXTENSION_IDS` on the production deployment, comma separated. A developer's unpacked copy can sit beside it on the dev deployment. Until it's there, Sign in answers "This isn't the PERM Tracker extension" and nothing else changes.
6. The site's side must be live first: Convex's `extensionLink` functions and the site's `/api/extension/` routes and `/settings/extension` page.
7. Make the reviewer's test account (a sample case, no real person's data) and put it in the notes above.
8. Paste the fields above, add the five screenshots, submit for review.
9. Once it's published, put the listing's URL in `CHROME_STORE_URL` in `src/app/(site)/(public)/extension/page.tsx`.
