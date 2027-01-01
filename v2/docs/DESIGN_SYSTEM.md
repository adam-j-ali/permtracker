# PERM Tracker design system

**The middle ground, Oct 15 2026.** The calm system of Oct 14 with its character
back. The few things that matter on a screen are solid objects, and everything else
sits quietly on the page. The calm pass aimed for simple, uncrowded and readable; on Oct 15 it read as too plain,
so the live site's character came back without its clutter.

The tokens live in `src/app/globals.css`, the rules are held by
`src/app/__tests__/calm-system.test.ts`, and the parts are in `src/components/ui/`.
When this file and the code disagree, the code is right and this file is stale.

## The rules

1. **One answer first.** Every page opens with its title, one short lede and the one
   fact it exists to give, then the one action that follows from it.
2. **Objects and ground.** The few things that matter are objects (`.object`: a 2px
   ink edge and a 4px hard offset, `--object-border`, `--object-shadow`): the case
   lookup, a calculator's inputs and its answer, Next up, the deadline hub, a case
   folder, the departures board. Around them, smaller things have the same ink edge
   with a 2px offset (`shadow-hard-sm`): buttons, inputs, cards, notes (`ui/note.tsx`)
   and figure tiles (`data/FigureRow.tsx`); a caveat's edge is amber. Folds and quiet
   panels sit on the tint (`bg-tint`, no edge); tables and charts sit under one ink rule.
3. **Lime is solid or an edge, never a wash.** Lime fills the main action and marks
   "now" or "you" (with ink on it, 9.8:1); a figure card holding a plain total takes the ink card,
   never lime (`lime-figures-mark-now-or-you.test.ts` lists the cards that keep lime); a lime edge (4px or more) can mark a
   panel. No pale lime or green wash anywhere (Oct 15): a wash behind text or a row is the tint. Lime is never text
   (2.05:1); green text uses the ink (`text-primary-text`, `.link`).
4. **Every case box says what a number gets**: when it'll likely be decided, and an
   email when DOL moves it (`CasePromises`, the bell on the lime).
5. **Square corners.** Every radius token is 0. `rounded-full` is kept only for
   things that are round by nature: dots, spinners, the switch.
6. **Sentence case everywhere.** No `uppercase`, no wide letter spacing.
7. **Mono only for case numbers, dates, the board and figures** in tables and ticks.
8. **One moment of motion at most.** Objects and cards never move or scale; a card that
   opens something grows a hard shadow under the pointer (`.lift`). Buttons keep `button.tsx`'s one-pixel lift behind `motion-safe`. Everything clickable that
   isn't a button changes colour or edge on hover and has a visible keyboard focus.
9. **The floor:** 16px body, 14px smallest text, 4.5:1 text contrast (3:1 large),
   3:1 for anything a reader must see to understand (control outlines, chart
   marks), 44px tap targets, full keyboard use, reduced motion honoured.

## Colour

Light values here. The dark values are in the `.dark` block beside them.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--background` | #FAFAFA | #111111 | the page |
| `--card` | #FFFFFF | #1A1A1A | a raised surface |
| `--muted` | #F5F5F5 | #222222 | a sunken ground, a hover wash |
| `--tint` | #EDF2E9 | #1B211C | a tone step: notes, tiles, folds, a chosen option |
| `--object-border` | #141414 | #8A8A8A | an object's 2px edge |
| `--object-shadow` | 4px ink | 4px black | an object's hard offset |
| `--folder` | #F7EBD3 | #2B2519 | the case page's manila folder |
| `--foreground` | #141414 | #EDEDED | text level 1 (17.65:1) |
| `--soft-foreground` | #3D3D3D | #C4C4C4 | text level 2 (10.41:1) |
| `--muted-foreground` | #5E5E5E | #A3A3A3 | text level 3 (6.21:1) |
| `--border` | #141414 | #6B6B6B | a line that groups content: a card edge, a table rule, a divider |
| `--input` | #141414 | #737373 | a line around a control, a chart mark (3:1 or better) |
| `--primary` | #2ECC40 | #2ECC40 | the main action's fill |
| `--primary-text` | #1A7A25 | #2ECC40 | green as text: links, focus, a chosen tab |
| `--ring` | #1A7A25 | #2ECC40 | the keyboard focus ring |

- **Which line colour.** `border-border` for a line that groups (a card edge, a table
  rule, a divider). `border-input` around anything a person types into or presses,
  and `bg-input` for a chart mark that carries a value (a median, a split point, an
  axis tick). Both are ink in light today; they've differed before, and a mark drawn
  in the wrong one vanished, so each keeps its own token.
- **Status and data colours** (`--data-good`, `--data-warn`, `--data-bad`,
  `--data-none`, `--data-info`, each with an `-ink` twin for text) appear in charts,
  status dots and badges, never on chrome. Text set ON one of these fills is black in
  both themes (the fills lighten in dark mode); the slate `--data-none` darkens there,
  so text on it turns white.
- **Stage colours** (`--stage-pwd`, `--stage-recruitment`, `--stage-eta9089`,
  `--stage-i140`, `--stage-closed`, each with an `-ink` twin) mark a case's stage:
  timelines, the case card and folder tab, the homepage's road and docket, and the
  wage request row (the PWD stage). They're never a spare colour or a pale wash (the
  fee breakdown's six fills are the one named exception).
- **Hatching** (`bg-hatch`, `bg-hatch-reverse`) means "not decided yet", "not known"
  or "withheld". It takes the text colour: `text-muted-foreground` for a placeholder,
  `text-input` where it has to be seen against a neighbour.

Contrast is tested: `calm-system.test.ts` checks every text token against every
surface in both themes.

## Type

| Role | Class | Size |
|---|---|---|
| Display (homepage, hub H1) | `text-4xl` | 30 to 36px, fluid (`text-7xl`: 34 to 44px) |
| Title (page H1) | `text-3xl` | 24 to 28px, fluid |
| Heading (H2) | `text-2xl` | 22px |
| Subheading (H3) | `text-lg` / `text-xl` | 18px |
| Body | `text-base` | 16px |
| Small (the floor) | `text-sm` | 14px |

`text-xs` is mapped to 14px and `text-5xl` and `text-6xl` to the display size, so an
old class can't break the scale. Space Grotesk 700 for headings (`font-heading`),
Inter for text, JetBrains Mono (`font-mono`) for numbers only. Headings are bold,
never black-weight. Prose runs at 68 characters at most (`max-w-prose` or
`max-w-3xl`); paragraphs are 1em apart with no indent.

## Space and layout

- Steps of 4, 8, 12, 16, 24, 32, 48, 64 and 96px. Blocks on a page sit 48px apart on
  a phone and 64px on a desktop. Cards have 16 or 24px inside.
- Widths: text `max-w-prose` or `max-w-3xl`; single-job pages `max-w-5xl` (1024px);
  wide pages (data, entity pages, the dashboard, cases, calendar) `max-w-7xl` (1280px),
  with `max-w-6xl` between them.
- **Beside the menu every page has one width** (owner, Jan 1 2027): `DataShell` centres one 1280px column in what the menu
  leaves, whatever measure the page sets, so no page ends half way across a wide screen. Charts, bars, tables, cards, forms
  and sections fill the column: never a `max-w-2xl` or `max-w-3xl` on them. Only running text holds a line length, which
  globals.css gives every paragraph there. A page's opening answer sits beside its picture, never under it.
- **One page shape:** header, breadcrumb, title block (H1, a lede of 25 words or
  fewer), the answer panel, main sections (H2, then content; a box only around a
  figure, a form or a table), folded detail, one next step, at most three related
  links, footer. At most five boxes and one lime element in the first two screens,
  and never a card inside a card.
- **One edge per part** (owner, Dec 26 2026): where one part ends and the next begins is always drawn, once. A section
  that opens with `SECTION_TITLE` (or an h2 in `CARD_TITLE` outside a box) starts with the 4px ink line and the lime tab,
  from globals.css, so no page writes it. A part folded to one row is `fold-row` (phone) or `fold-row-wide` (computer):
  a 2px line above and below, and rows in a run share theirs. `part-plain` leaves the line out where the page already
  draws the seam. Everything that opens or leads somewhere answers the mouse with a wash or an underline, never a move.
- **First things first** (owner, Nov 11 2026), the order inside that shape on every page:
  1. the way in: the search or lookup box, or a tool's own inputs, in the first screen at every width;
  2. the overview: the answer, or three summary figures at most;
  3. the list: 25 rows a page, a compact row (three lines or fewer on a phone, one tap target), a pager;
  4. the rest: sections with a heading each, the long ones folded, then questions, then sources.
  One lookup a page. A figure, a chart or a lookup appears once. Nothing sits above the list that isn't
  the way in or the overview. A list page is eight phone screens or fewer with its list loaded.
- A grid holding form controls needs `grid-cols-1` and `[&>*]:min-w-0` below its
  breakpoint (`responsive-grid-tracks.test.ts`), or iOS sizes the track from the
  control and it overflows.
- **Phones with a notch** (Oct 24 2026): the page runs edge to edge (`viewport-fit=cover`), colours
  fill the screen, and words and buttons keep clear by the inset the device reports. A new wide
  column uses `mx-auto` with one of the listed widths (globals.css, "The device's own insets") or is
  added to that list. A new control pinned to an edge adds `env(safe-area-inset-*)` to its offset
  (`device-insets.test.ts`). Chrome on iPhone keeps pages inside the safe area anyway, so leave its
  side strips alone.

## Parts

| Part | Where | Notes |
|---|---|---|
| `Button`, `buttonVariants` | `ui/button.tsx` | default (lime, the main action), outline, secondary, ghost, destructive, link. 44px on touch. A working button keeps its label and width and shows a spinner. |
| `choiceVariants({ on })` | `ui/choice.ts` | every row of choices (filters, views, tabs on a page): the chosen one is solid lime with an ink edge and `aria-pressed`, at the same weight as the rest so picking never moves the row. |
| step switch | `home/JobCodeTabs.tsx` | a few steps that each show one picture: one bar holding every choice, a single lime block that slides to the picked one, the rest plain and pressable (owner, Nov 2 2026: a column of cards, then a joined tab strip, didn't read as something you switch). Tabs pattern, left and right arrows. |
| `.link` | `globals.css` | every text link: green ink, 1px underline, 2px on hover. Use `[&_a]:link` for links inside prose you don't render. |
| `ToneBadge`, `CaseStatusChip` | `ui/badge.tsx` | a status in its own words on the colour of what they mean (`TONE_FILL`, `CASE_STATUS_FILL`). `cases/LiveStatusChip.tsx` is the chip with a coloured square, for a case's live DOL status. |
| `Input`, `Textarea`, `Switch`, `Checkbox` | `ui/` | an `--input` outline, 2px with a small hard shadow on the two text boxes and 1px on the switch and checkbox; a 2px `--ring` ring with a gap on keyboard focus; 16px text at every width (iOS zooms below that). |
| `Dialog`, `Popover`, `DropdownMenu`, `Tooltip` | `ui/` | the only things with a shadow; they fade in 120 to 150ms. |
| `Skeleton`, `.skeleton-pulse` | `ui/skeleton.tsx`, `globals.css` | each page's own loading shape at measured heights, with a quiet sweep. |
| `FinePrint`, `MoreText`, `PageBasics` | `components/data/` | folded detail: a native `<details>`, so the words stay in the page for search and the palette. |
| `IndexHeader`, `ProfileHeader`, `Chapter`, `ChapterNav` | `components/data/`, `components/entities/` | the top of list pages and of employer, firm and occupation pages. |
| `CaseLookupForm`, `CaseNextStep` | `components/tools/` | the case-number box (a plain GET form, works without scripts) and the one next step for someone waiting on a case. |
| `DidYouMean`, `NameGroups` | `components/search/` | "did you mean" for any empty search; the pages a name can mean, beside its filings. |
| `RecentSearchesField`, `useRecentSearches` | `components/search/RecentSearches.tsx` | every search box's recent searches: a short list under the empty, focused box, with Clear, kept in the browser only (`lib/search/recentSearches.ts`). A new search box goes inside one, around its label, or `search-boxes-keep-no-history.test.ts` fails. |
| `ChartTips`, `DateRuler` | `components/data/`, `components/tools/` | every chart's hover and tap readout; a deadline drawn as a ruler. A chart wider than a phone passes its scroll box's classes as `scroll`, so the one tab stop is the box that scrolls. |
| `ScrollBox` | `ui/scroll-box.tsx` | a table or strip that scrolls sideways on a phone: a named region with a tab stop, so a keyboard can reach it. A box holding links already has one and needs nothing. |
| `PageHeading`, `AppBreadcrumb`, `SettingsCard` | `app/(authenticated)/components/`, `components/settings/` | the signed-in app's title block, trail and settings sections. |
| `data-private`, `PrivacyMask` | `lib/privacyMask.ts`, `components/security/PrivacyMask.tsx` | the privacy mask for screen sharing: a signed-in part that shows a client's name, an employer on a case, a case or receipt number, an email address, a note or a document marks that element `data-private`, and it blurs while the mask is on (Settings, the account menu, Alt+Shift+P). Mark the smallest element that holds the detail. A native `title` on it is lifted while masked; a tooltip set outside it reads `usePrivacyMaskOn`. |

Month names and date labels come from one module, `convex/lib/months.ts`
(`MONTH_NAMES`, `MONTH_ABBR`, `longDate`, `shortDate`, `monthYear`), plain string
work so the server and every browser print the same day
(`one-month-list.test.ts`).

## Tables and charts

- **Tables:** sentence-case heads, 44 to 48px rows with 1px rules and no zebra,
  numbers right-aligned in tabular mono. On a phone a table becomes a list of short
  cards (the case browsers: number and status, then who, then when), CSS only where
  the rows can be restacked, so they exist once.
  A table cell never gets `overflow-wrap: anywhere` or `break-all`: beside cells
  that can't wrap, the table gives it one letter's width
  (`table-cells-keep-their-words.test.ts`). A long value gets a `min-w-` box inside
  the cell, or the rows become a list (`FilingRows`, the admin page's latest alerts).
- **A list of cases flags only exceptions** (the case folders and list rows, Dec 14 2026): an open RFI or RFE, a
  duplicate, and an audit, RFI, denial or withdrawal from DOL (`isFlaggedStatus`) wear an ink edge, beside the name in
  a row; the case's ordinary course (its progress, a DOL status in line or certified) keeps its colour with no box
  (`LiveStatusChip quiet`). The folder's countdown block stands alone, never boxed inside the folder.
- **Charts:** a sentence-case title and at most four horizontal gridlines. One highlight
  colour marks the reader's own thing (their case, DOL's current month). Status and
  stage colours appear only where they mean something. A readout shows on hover, focus
  and tap (`ChartTips`). SVG `<text>` carries a trailing space so labels don't glue.
- **Which chart** (`retired-charts.test.ts` keeps the replaced ones out). The first line is the takeaway, its number worked out from the data; nothing worth saying means no chart.
  - **How long:** one bar from day zero to the day half were done (`WaitBars`). **Pay:** a green bar from $0 on a dollar scale (`PayBars`).
  - **How many, by month or by days taken:** columns, the count on the tallest, now in lime (`ColumnChart`, `DaysColumns`).
  - **How something moved:** a plain line, up to four points named on it, the newest in lime (`QueueReadings`). A median or a rate over time is a line too (`ColumnChart line`): a column's height reads as an amount.
  - **Parts of one whole**, two to five, where the share is the answer: a ring, the whole in its middle, every figure in the list beside it (`RingChart`; `joinSmallest` holds a longer list to five). Never two rings to compare, never three in view, never a month's ring beside another month's: that's bars or columns. A bar that filters the list under it stays a bar.
  - **One share of a limit, or of the way to an end:** a half ring with its number and its end inside in words (`Gauge`, "68 of 90 days"): days used of the days allowed, a wait so far, a chance out of 100. Lime when it's the reader's own.
  - **What share:** over time, columns out of 100, green approved and red denied; between things, one bar each on a 0 to 100 scale (`BarRows` with `max={100}`), never against the biggest row.
  - **Where:** the state map; a list beside it shares its pick and shows a second figure, never the same one.
  - Figures and names sit on the marks at 390px; a key only where a label can't. `data-tip` on every mark, a table behind.
  - Figures within a tenth of each other are a sentence, never a row of equal bars (`hardlyDiffer`).
  - Never a middle-half band, box plot, notch, squares to count, dots with margin lines, squares scattered on a timeline, staircase, grid of months held, or bars by weekday: quartiles, percentiles and margins go in words, the readout or the table.
- **A month tick says it's a month:** "Jun ’25" from `monthTick` (`convex/lib/months.ts`);
  "Jun 25" reads as a day. A readout names a day with `shortDate`.
- **Every figure carries its date** and names its source (`DataProvenance`).

## Motion

Nothing animates on load or on scroll. What moves, and why:

| What | How | Why |
|---|---|---|
| Hover, press | colour, underline or edge, 150ms; a button also lifts 1px | says the thing can be pressed |
| Menus, dialogs, popovers | fade, 120 to 150ms | shows where a new layer came from |
| Folds | the browser's own `<details>` | shows what opened |
| Loading skeleton | a faint band, 2s cycle, starting after 0.2s | a fast load never sweeps, and a slow one doesn't look frozen |
| Spinner | inside a working button | the button keeps its label and width |

`MotionConfig reducedMotion="user"` wraps the site (`shared-providers.tsx`). Under
reduced motion the sweep stops and the skeleton keeps its still ground. The gate
fails on `whileInView`, `whileHover`, `whileTap`, a lift or press without `motion-safe`, `transition-all`,
`animate-bounce/ping/pulse` and any looping animation but the sweep and the spinner.

## Words

Sentence case, and sentences of 20 words or fewer. Buttons start with a verb and run to
four words at most ("Check", "Email me changes", "Add case"). One term per thing:
case number, case alert, follow, queue alert, estimated decision; "wage request" in
public, "PWD" in the app. Numbers with separators; "October 27, 2026" in sentences and
"Oct 27" in tables. An empty state is a title, one sentence and one action. An error
sits under its field, with a summary at the top of the form.

## Pictures

**Image-led, by the owner's direction (Oct 21 2026):** a section leads with its picture and says little. Its motion,
if any, is one scroll-scrubbed move the reader drives (a list that lights with its picture, a photo that grows, cards that
stack), with the finished layout under reduced motion and a simple stack on phones. The patterns and which fit this site:
`~/.claude/explanations/20261021_details_so/RELEVANCE-PERMTRACKER.md`. The case box stays above the fold.

**An article's picture is a photo first** (Nov 2 2026, on three /blog cards side by side). For every header and listing card
(`scripts/article-heroes.json`, `make_article_heroes.py`), in this order: a relevant photograph (the agency's building,
a courthouse, people at the work the article is about; Wikimedia Commons, US government works, Openverse, or stock when
it's relevant), credited in `imageCredit`; then a drawn or colourful picture in the site's palette; then a screenshot,
only when the screen itself is what the article is about. Never an unrelated photo for colour, never an identifiable
face without a licence that allows it, and every picture still unique to its article (`article-pictures.test.ts`).

**A short clip beats a still where something happens** (Oct 26 2026). A lookup
answering, a date moving the deadlines behind it, a filter narrowing a list: record the real app doing it, a few seconds
long, with `scripts/record_tour_videos.mjs`, and show it in a `VideoFigure` (poster until the reader presses play, then a
loop, Pause on the same button: WCAG 2.2.2). Longer only when the flow needs it. Off the site, where a platform plays no
video (Medium, Product Hunt's gallery), the same clip goes as an animated GIF with alt text. A still stays a still when
nothing in it moves.

**One moving piece per page, and few pages have one** (Oct 21 2026). Pinned pieces: the attorney page's
sideways ribbon (`TourStage`), the guides and blog topic cards (`TopicStack`). Every other page that wants pictures uses
plain bands (`StageBand`): paper and ink alternating, words on one side, a real capture on the other, stacked, in the
page's own column (`measure`). For a developer the picture is a real request and its reply as text (`CodeWindow`).

**Scroll-written values are registered CSS variables** (the `@property` block in `globals.css`, `inherits: false`),
written on the element that reads them, once per frame. An inherited variable written on a section restyles the whole
section every frame: the topic cards spent 1,110 ms of style work over one scroll before, 76 ms after.

The real thing first: a capture of our own page or app, the agency's own document page, a chart drawn from the data.
A drawing only where nothing real can be photographed (a mechanism, a topic), and then from the real numbers; where
drawings go and where they don't is `.planning/anatomy-figures-plan.md`. Every picture:

- is labelled when it isn't the live thing ("Example case", "Demo account", "Sample firm");
- carries its source and date in the credit line (`article-pictures.test.ts` fails on an uncredited figure or a repeat);
- has one job: it sits beside the sentence it proves, cropped to the part that matters. The spot to look at is
  marked, and a caption says what to see;
- has alt text saying what it shows and what it means, and any text inside it readable on a phone at 4.5:1;
- is looked at full size before it ships, and taken again when the page it shows changes.

A small picture is one of the site's own colour drawings: `BoldPicture` (`src/components/ui/bold-picture.tsx`), one clear
object seen from above one corner, a dark ink edge, three flat tones a face, one lime part, on a soft tint the page sets
for each theme. All are drawn by `scripts/bold-pictures/build.mjs` into `public/images/bold/` and `src/lib/boldPictures.ts`,
one shape for all, readable at 112 pixels, a few KB each. Use one where a page or a tile needs to say what it is at a
glance and there's no chart or capture of the real thing; never two for one idea, never as filler. **3D or flat:** the 3D
one is the normal picture: the home page, a page's opening, a topic's card, an empty screen. `flat` takes the straight-on
drawing of the same object (`flat.mjs`, `public/images/flat/`) for a step in a sequence, a state (done, now, not yet) or a
picture about 64 pixels wide beside a choice in a form, where the 3D one gets busy and hides which is which. A receipt's
steps are the pattern (`RoadTimeline`, `StopArt`): one line, done ticked, now ringed, ahead in dashed grey, the days between
written on it. No picture in a list's rows, a result, a figure, a notice or a settings row. With a mouse, one part
of each answers the pointer (`PictureMotion`, `src/components/ui/picture-motion.tsx`): the root's `data-spot-act` says how
(`show-near`, `lift`, `aim`, `slide`, `follow`) and the build marks the part.
Never the whole picture moving; the still file on a phone, a pen or reduced motion. A moving one
is a client component that renders its first pose on the server (`src/components/figures/`, the kit in
`src/components/iso/`, the one lime part classed `iso-accent`), its dates from the central rules or the readers the site's
own pages use, and its caption saying in words what the motion shows. **Every moving drawing is the owner's exception to
the motion rules (Oct 21 2026):** each runs by itself and pauses at its ends, page scrolling pushes it, and dragging moves
it, the run resuming a second after either. Each carries a Pause button (`MotionToggle`; WCAG 2.2.2, motion over 5 s), hidden
under reduced motion, where the figure holds still and only dragging moves it. No slider or keys (owner's call). Films: captions never cover
what's shown, no frame is empty, and every film is checked frame by frame before its final encode
(`~/money/video/hyperframes/permtracker-campaign/SOURCES.md`).

**A picture made of overlapping parts scales as one** (owner, Oct 25 2026: below 1280px the attorney hero's case card
had dropped under the dashboard, "just make whole thing smaller instead"). `AttorneyHero` is an `@container`; the hub and
the card are shares of its width, and the reminder's type is in container units. `AppWindow fluid` sizes the window's
title bar, dots, URL and lime offset in `cqw`, equal to the fixed sizes at the 1,336px container. The hero keeps its
wide capture at every width (`HUB_WIDE`): the phone capture would change the picture's shape.

**A sample says so once**: "Sample cases." (owner, Oct 25 2026, cutting "The employers are invented."). `AppWindow`'s
default caption still carries the longer line for its other callers. **A badge made for both themes shows one tile,
swapped by theme** (`FirmSiteSection`), never light and dark side by side.

**Share cards lead with a picture**, and none carries a live
figure. A page's card is its real screenshot, framed, figures masked where they move (`scripts/make-page-cards.mjs`).
An article's card is its own header with the title on an ink band and the wordmark small (`lib/content/og-image.tsx`).
A photo is cut to fill and credited only where a CC BY licence asks. Forms and sample screens stay whole. Our own
pages' screenshots are drawn as the house window with grey bars instead, since each holds the figures of its day. An employer, firm or
occupation card is its kind and name beside a drawn manila case folder with the kind's Phosphor icon
(`lib/entityOg.tsx`), and takes no count. All are 1200x630 JPEGs from one kit (`lib/cardKit.tsx`), held by
`social-share-cards.ssr.test.tsx`.

### Drawn previews and answers (Dec 9 2026)

- **A "what you get" preview is the app drawn from its sample data** (`GreenCardCollage`, `DeadlinesCollage` in
  `src/components/greenCard/GreenCardCollage.tsx`; the sign-up tiles' `MiniRoad` and `MiniBoard`): layered paper cards
  on squared paper, colours by value (so a dark panel or dark mode can't flip them), colour only by meaning. Never a
  screenshot, never a dark card on a dark panel. The road reads the sample's own road (`caseRoadView`), never a copied
  list of steps.
- **A tool's result is an answer**: the verdict large with the action's check, each option a card with fact chips
  (green what it spares, yellow what it needs), the reader's own live figure (their bulletin line), buttons, the rule
  small (the green card quiz, `VisaChooser`).
- **A hub leads with its answer and its figures** (`/after-perm`: the receipt check beside the title, the road band's
  live stops via `loadBandCards`, each step's form pictured, pages as cards, a fork as two sides).
- Cards in a grid take their own height when one holds far less (`items-start`); a lone last field or filter spans its
  row (the timeline form, `FilterableStatTable`'s wrapping row).

## Emails

Every email is one layout, `EmailLayout` (`src/emails/components`), and opens on what happened.

- **The top.** The black band, then the hero: one short title in large type, which case or receipt under it. A status
  fills it with that status's colour; news and a confirmation take the light blue; a welcome takes the solid lime. A
  denial opens soft, with the red on its strip, and so does an account's deletion, with "deleted" in red (`red`). A code,
  a security notice or a letter has no fill. No pale green.
- **The greeting.** "Hi Jordan," (`Greeting`) opens the deadline reminders, the weekly email, the check-ins and the letters.
- **What the reader picked** (`Picked`) is marked in lime inside the sentence that asks them to confirm it.
- **A code's button** opens its page with the code typed in, never sent (`convex/lib/codeLink.ts`).
- **One figure at most.** The was-and-now strip (`StatusRail`), the road (`StepStrip`, `RoadBar`), bars (`BarList`), the
  date (`BigDate`) or figure tiles (`FigureTiles`). A drawing (`EmailPicture`) sits only on a confirmation, an invitation,
  a welcome or product news, never beside a decision, a deadline or a code.
- **One main button** (`MainButton`, lime), the other links as 44px lines, and at most one `NextStep` box.
- **Text and touch.** 16px body, 14px at least, 44px targets, 4.5:1 in light and dark. The `<style>` in `EmailLayout` holds
  the dark colours; each fill keeps its ink there.
- **Mail apps.** Tables for layout, PNGs from our own site with a set width and empty alt text (the title says it), every
  email readable with pictures off and well under Gmail's 102 KB. `scripts/email_pictures.mjs` makes the PNGs; the
  site serves a new one before Convex sends an email that names it.
- **The plain text** carries the same facts and links: `htmlAndText` makes it from the template, or the sender writes it.

## The gates

| Test | Holds |
|---|---|
| `src/app/__tests__/calm-system.test.ts` | no hard shadows, no hover movement, no `transition-all`, no black-weight headings, no all-caps, no self-running Motion props, reduced motion on, no loops but two, no textures, square corners, no wide tracking or black borders, one hatch, no pale lime wash, no hairline grouping box, the object shadow and caution tape only on their named rules, stage colours only on stages, token contrast in both themes |
| `src/app/__tests__/design-polish.test.ts` | mono's zero marked (`"zero"`), full-height screens in svh, every dropped outline replaced, a picked option never moving its neighbours (one weight, or `.steady-bold`), stacked pieces fading as a group, fades eased through eight stops, an opening quote mark hung (`.hang-quote`), icons centred on their first line, no weight under 400 or typed size under 14px, the button's no-wrap |
| `no-glued-jsx-text.test.ts`, `scripts/audit_glued_text.py` | words that render without a space between them (the rendered audit is the authority) |
| `responsive-grid-tracks.test.ts`, `form-controls-min-width.test.ts` | form grids that overflow on iOS |
| `one-month-list.test.ts` | one list of month names |
| `scroll-targets.test.ts` | every place the assistant can scroll to exists |
| `no-controls-in-summary.test.ts` | nothing pressable inside a `<summary>` (a fold's toggle): a count that links goes inside the entry |
| `privacy-mask-surfaces.test.ts` | every signed-in surface that shows a client's details keeps its `data-private` mark, and every part naming a case through `caseTitle()` carries it |
| `scripts/audit_axe.mjs` | axe-core to WCAG 2.2 AA over rendered pages, both themes, 1440 and 390. It exits 1 on anything serious. Run it against the dev server on production data |

## Storybook

`pnpm storybook` (:6006). Every UI part has stories in light and dark. The app's real
pages are drawn from a recorded sample firm under "Tour/App pages"
(`src/components/tour/`). Theme is a class on `<html>`, so a capture of the dark theme
has to set it.
