# Batch 7: Privacy Policy draft (not live)

This is a draft for the owner to read. Nothing here is on the site. The live Privacy Policy
(`src/app/(site)/(public)/privacy/page.tsx`) and the consent version (`POLICY_CONSENT_VERSION` in
`convex/lib/policyConsent.ts`, now `2026-11-18`) are unchanged on this branch.

## Why the policy needs a change

A case can now go past the I-140, and two of its new fields are personal data the policy doesn't
list today: the country of birth and the chargeability country. Its new dates and receipt numbers
fit the policy's "Important dates" line loosely, but they're better named. A bulletin alert switched
on from a case uses the account's own address for a list the policy already covers, and the draft
says so plainly.

Until the policy below is live, the green card section shouldn't ship to production.

## Proposed text: Case Data list (add these items)

- The green card's own steps, if you enter them: whether the case goes through adjustment of
  status in the US or a visa at a consulate, the preference category and its kind (such as EB-2 or
  EB-3 other worker), and the dates of the I-485, the work permit, the travel document, the
  National Visa Center, the DS-260, the interview and the card.
- USCIS receipt numbers you enter for the I-485, the work permit and the travel document. We use a
  receipt number only to show it on your case and to link it to the public status page you ask for.
- The country of birth and, when it differs, the country the case is charged to. We store each as a
  two-letter country code. We use them to name the visa bulletin line your case is in, and nowhere
  else. They're deleted with the case or your account.

## Proposed text: a bulletin alert from a case (new paragraph under the list subscriptions)

If you switch on "Email me when this line moves" on a case, we send the visa bulletin alert for
that case's line (its category and the bulletin column its country falls in) to your account's
address. It's the same alert anyone can sign up for on the bulletin pages, with the same link to
stop it in every email. We store your address and the line, never the country of birth itself.
Two cases on the same line share one alert. If your account's address hasn't been confirmed, we
email it once to ask first. The alert stops when you switch it off, use the link in an email, or
delete your account.

## Proposed text: Cases you choose to count in the public figures (drafted Tue Dec 1 2026, held for the owner's approval)

Built and tested behind a switch that's off (`LATER_DATES_COUNTED`, convex/lib/countedCaseDates.ts): the hourly merge
counts these dates only for an account that switched counting on AND accepted the policy version that names them.
Nothing changes for anyone until the owner approves this text. The first bullet of "Cases You Choose to Count in the Public
Figures" would read (the addition in bold):

> If you switch on "Count my cases in the public figures" in Settings, the dates on the cases saved in your account are
> included, each hour, in the figures our public pages show for how long each step takes: the day a prevailing wage
> request was filed and issued, the day a PERM application was filed and decided, and the day an I-140 was filed and
> decided, with the I-140's category and whether premium processing was used. **After the I-140, the day an I-485 was
> filed, its biometrics appointment, its interview and the day it was decided, the day a work permit and a travel
> document were approved, the day of a consulate's interview and the day the green card arrived count too, once you've
> accepted this version of the policy.**

The one sentence signed-in people see in the banner, on the accept page and in the change email:

> If you count your cases in the public figures, their dates after the I-140 (the I-485, the work permit, the travel
> document, the consulate's interview and the card) count too, once you accept this change.

## When it ships

1. Put the text above into the policy page, with the page's own date.
2. Raise `POLICY_CONSENT_VERSION` to that date, so signed-in people see the change and confirm it.
3. For the counted dates: set `LATER_DATES_VERSION` to that date, `POLICY_CONSENT_VERSION` to it, the banner
   sentence above as its entry in `POLICY_CHANGE_SUMMARIES`, and `LATER_DATES_COUNTED` to true, all in one commit
   (src/lib/__tests__/policy-covers-switches.test.ts fails any of them missing).
4. Deploy Convex, then the site, the way CLAUDE.md says.
