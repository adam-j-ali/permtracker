# Privacy change for Keep reading while the tab is closed (draft)

A draft for the owner's yes. Nothing here is on the site yet. The feature ships switched off
(`USCIS_BACKGROUND_READING` in `extension/src/uscis/flags.ts`), and it goes on in the same release as the policy
line below. `extension/__tests__/keepReading.test.ts` fails a build where one is live without the other.

## Where the words go

The phrase "never keeps a USCIS session alive" isn't in `src/app/(site)/(public)/privacy/page.tsx`. The page's
extension section prints one line, `USCIS_READING_PRIVACY_LINE` in `extension/src/uscis/policy.ts`, and the
/extension page prints the same constant, so the change goes in that constant. Today it starts:

> If you turn on USCIS account reading in our Chrome extension, it reads the case information your browser receives
> while you're signed in to your own USCIS account, and reads it again when you open your account, or within two
> hours of your own visit, no more than once every four hours. It never sees or stores your password, and it never
> signs in for you. ...

## The two sentences to add

After its first sentence:

> If you also turn on Keep reading while the tab is closed, it asks your USCIS account for your cases every 10
> minutes while Chrome is open, which keeps you signed in to USCIS. If USCIS signs you out anyway, it stops and tells
> you, and it starts again the next time you open your account.

And one more once the site stores the signed-in state (the server change in the report):

> We keep whether it's on and whether you were signed in at its last check, so the site can show you.

"It never sees or stores your password, and it never signs in for you" stays true and stays in.

## The whole line, as it would read

> If you turn on USCIS account reading in our Chrome extension, it reads the case information your browser receives
> while you're signed in to your own USCIS account, and reads it again when you open your account, or within two
> hours of your own visit, no more than once every four hours. If you also turn on Keep reading while the tab is
> closed, it asks your USCIS account for your cases every 10 minutes while Chrome is open, which keeps you signed in
> to USCIS. If USCIS signs you out anyway, it stops and tells you, and it starts again the next time you open your
> account. We keep whether it's on and whether you were signed in at its last check, so the site can show you. It
> never sees or stores your password, and it never signs in for you. With USCIS account reading on, the extension
> passes our server what your own USCIS account page receives, after removing your name, A-Number, date of birth,
> address and other identifying details in your browser. We keep only receipt numbers, forms, statuses, update codes
> and the dates and times USCIS updated each case, use them to show your cases and alert you to changes, including
> updates USCIS makes without a new notice, and discard the rest. You can turn it off, or delete what it saved, in
> Settings at any time.

## The consent line in the popup

Shown unticked under the switch, before anything runs (`KEEP_CONSENT_TEXT` in `extension/src/uscis/keepReading.ts`):

> Keep reading my USCIS account while its tab is closed. The extension asks USCIS for my cases every 10 minutes, which
> keeps me signed in. USCIS's terms may not allow that. USCIS could sign me out, ask me to sign in again, or close an
> account that uses a tool like this.

The switch beside it reads "Keep reading while the tab is closed". Ticking the line turns the switch on.

## The /extension page's permission rows

In `src/app/(site)/(public)/extension/page.tsx`, the list of what the extension asks Chrome for, when the switch goes on:

- **Alarms** (replaces today's row): "Wakes the extension every six hours to check whether your saved USCIS details are
  over a week old, for the reminder you can turn off, and, with Keep reading while the tab is closed on, every 10
  minutes to read your USCIS account."
- **Notifications** (new row): "Asked for only when you tick the line for Keep reading while the tab is closed, never
  at install: one notice when USCIS signs you out, with a button that opens your account. Unticking it gives it back."
- **Your USCIS account's site** (adds a clause): "... to read the case information your own account page receives,
  and, with Keep reading while the tab is closed on, to ask your account for your cases every 10 minutes. Turning
  reading off gives it back."
