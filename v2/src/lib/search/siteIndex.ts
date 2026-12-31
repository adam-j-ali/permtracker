/**
 * Every page a person can be sent to by name, for the search palette and for
 * the 404 page's "did you mean". Built from the site map (lib/siteMap.ts), so
 * a page is called here what it's called in the header, the menus and its own
 * title. A plain module, so neither reader has to load the other.
 */

import {
  HEADER_PAGES,
  LEARN_PAGES,
  PAGE_NAMES,
  SECTIONS,
  type SitePage,
} from "@/lib/siteMap";
import { MONTH_FORMS } from "@convex/lib/monthAlerts";
import { searchRows } from "@/lib/search/rowsHref";
import { SEARCHED_AS } from "@/lib/search/searchedAs";
import { AIRPORTS, airportHref, airportNamed } from "@/lib/airportWaits";
import { FORM_SAID, trackerHref, TRACKER_FORMS } from "@/lib/uscisFormFaces";
import { FORM_PAGES } from "@/lib/uscisForms";
import { offersPremium } from "@/lib/uscisPremium";
import { FIELD_OFFICES, isCenter, N400_OFFICES_PATH, POSTED_PLACES, USCIS_OFFICES } from "@/lib/uscisOffices";
import { CENTERS, centerLetters, SERVICE_CENTERS_PATH } from "@/lib/serviceCenters";
import { IMMIGRATION_STATES, immigrationStatePath } from "@/lib/immigrationStates";
import { US_STATE_NAMES } from "@/lib/usStateNames";
import { reviewStages, stageInSentence } from "@/components/rfi/stageMeta";
import questionMap from "../../../scripts/data/question_map.json";

export interface SiteIndexEntry {
  label: string;
  href: string;
  group: string;
  keywords: string;
  /** The visitors' questions this page answers (scripts/data/question_map.json): the palette reads them like its name. */
  aliases?: string[];
  /** Shown before anything is typed: the site's main jobs. */
  main?: boolean;
}

/** Each page's questions, from the one list of the questions visitors ask and the page that answers each. */
const QUESTIONS: ReadonlyMap<string, string[]> = (() => {
  const out = new Map<string, string[]>();
  for (const { question, page } of questionMap.questions) out.set(page, [...(out.get(page) ?? []), question]);
  return out;
})();

/** What the palette shows before anything is typed, in this order. */
export const MAIN_JOBS: readonly string[] = [
  "/perm-case-status",
  "/case-search",
  "/tools/perm-timeline-calculator",
  "/perm-queue#wait",
  "/perm-employers",
  "/visa-bulletin",
];

/**
 * The words people type for a page whose name doesn't carry them. A name is
 * short ("By city"); without these the fuzzy match can't tie "worksite",
 * "naics" or "nationality" to the page that filters by it.
 */
export const PAGE_KEYWORDS: Readonly<Record<string, string>> = {
  "/i140-awaiting-visa": "approved i-140 i140 backlog by country waiting for a visa number",
  "/visa-bulletin": "cross-chargeability chargeability spouse country of birth priority date two countries compare visa bulletin countries bulletin history chart eb-2 india vs rest of world over time",
  // Renamed Nov 25 2026 (one name per page): the words people searched under the old names stay findable.
  "/perm-queue": "queue backlog pending waiting in process how many cases ahead line processing time processing times how long perm takes",
  "/tools/green-card-renewal": "renew green card renewal i-90 i90 card expired expiring expires replace permanent resident card 10 year ten year six months early",
  "/tools/pwd-validity": "pwd expiry expiration expires expired expiring prevailing wage determination valid until how long is a pwd good for wage determination expiry date june 30",
  "/tools/annual-asylum-fee": "annual asylum fee aaf asylum fee pay asylum fee $105 $102 $100 yearly asylum fee i-589 fee missed asylum fee eoir payment portal my.uscis.gov notice cuota anual de asilo pago asilo",
  "/tools/asylum-clock": "asylum clock ead work permit employment authorization c8 (c)(8) i-765 i-589 150 days 180 days asylum seeker when can i work",
  "/tools/unlawful-presence": "unlawful presence overstay overstayed 3 year bar 10 year bar three year ten year permanent bar 180 days i-94 expired 212(a)(9)(b) 212(a)(9)(c) d/s duration of status i-601 i-601a waiver",
  "/self-petition": "self petition self-petition self petitioning niw national interest waiver eb-1a eb1a extraordinary ability without employer no employer sponsor myself",
  "/uscis-form-editions": "uscis form edition date dates version accepted rejected i-130 i-485 i-485j i-765 i-140 i-131 i-129 n-400 i-90 i-751",
  "/uscis-filing-fees": "uscis fee schedule g-1055 g1055 filing fee cost how much form i-485 i-130 i-140 i-765 i-131 i-90 i-751 n-400 i-539 i-129 paper online",
  "/tools/which-uscis-form": "which form which uscis form do i need file form finder selector green card work permit travel document citizenship asylum tps daca appeal i-140 i-485 i-130 i-765 i-131 n-400",
  "/premium-processing": "premium processing i-907 i907 pp fee cost how much 15 business days 30 45 refund expedite faster forms h-1b o-1 opt",
  "/eb-1-green-card": "eb-1 eb1 eb-1a eb1a eb-1b eb1b eb-1c eb1c extraordinary ability outstanding professor researcher multinational manager executive processing time priority workers i-140 tracker",
  "/h-4-visa": "h-4 h4 h-4 ead h4 ead h-4 visa h4 work permit spouse dependent c26 (c)(26) i-539 i-765 processing time extension renewal status tracker",
  "/opt-tracker": "opt tracker opt status check stem opt extension f-1 work permit ead (c)(3) c3 i-765 processing time how long pending approved",
  "/niw-processing-time": "niw eb-2 niw eb2 niw eb2niw national interest waiver i-140 i140 self petition how long processing time wait premium processing i-907 45 business days scops service center",
  "/visa-processing-times": "visa processing time by visa how long uscis petition l-1 e-2 tn p-1 r-1 o-1 f-1 b-2 reentry wait",
  "/l-1-visa-processing-time": "l-1 l1 l-1a l-1b l1a l1b blanket l intracompany transferee visa petition i-129 how long processing time wait premium processing",
  "/e-2-visa-processing-time": "e-2 e2 e-1 e1 e-3 e3 treaty investor trader australian visa petition i-129 how long processing time premium",
  "/tn-visa-processing-time": "tn visa usmca nafta canadian mexican professional petition i-129 how long processing time premium",
  "/p-1-visa-processing-time": "p-1 p1 p-2 p-3 athlete entertainer artist visa petition i-129 how long processing time premium",
  "/r-1-visa-processing-time": "r-1 r1 religious worker minister visa petition i-129 i-360 eb-4 green card how long processing time",
  "/f-1-change-of-status-processing-time": "f-1 f1 j-1 m-1 student change of status i-539 i539 reinstatement extension how long processing time premium",
  "/b-2-extension-processing-time": "b-2 b2 b-1 b1 visitor tourist visa extension stay i-539 i539 how long processing time",
  "/reentry-permit-processing-time": "re-entry reentry permit refugee travel document i-131 i131 green card travel abroad how long processing time",
  "/o1-visa-processing-time": "o-1 o1 o-1a o-1b o-2 o1a o1b extraordinary ability visa petition i-129 how long processing time wait premium processing i-907 scops service center",
  "/policy-changes": "policy changes news rule rules proposed rule final rule federal register executive order proclamation bill congress court case ruling lawsuit supreme court scotus docket oral argument granted decided opinion balca",
  "/tps": "tps temporary protected status countries country list designated designation end date ends terminated termination extended extension re-register re-registration window i-821 i821 el salvador sudan ukraine lebanon venezuela haiti honduras nepal nicaragua syria somalia ethiopia yemen burma myanmar south sudan afghanistan cameroon court order supreme court federal register",
  "/refugee-admissions": "refugee admissions 2027 ceiling arrivals usrap i-590 refugees by nationality month resettlement follow to join i-730",
  "/diversity-visa": "diversity visa lottery dv 2027 green card lottery dv-2026 dv status number current paused selectees",
  "/refugee-asylee-green-cards": "refugee green card processing time asylee asylum green card approvals i-485 i485 hold pause freeze cuban adjustment act ajuste cubano ley de ajuste somali how many approved 2026",
  "/humanitarian-parole": "humanitarian parole uscis parole chnv uniting for ukraine u4u re-parole reparole i-134a i-134 i-131 family reunification cuba haiti nicaragua venezuela afghan parolee sponsor work permit",
  "/daca": "daca deferred action childhood arrivals dreamers renewal renew when to file 120 150 days expiration expires i-821d i821d how long processing time initial request fifth circuit court texas",
  "/tools/cspa-age-calculator": "cspa child status protection act age out aging out turning 21 dependent child",
  "/for-employers": "employer employers company hr human resources people team global mobility immigration manager in-house track our company's perm cases follow every case email when certified",
  "/perm-case-status": "check track lookup status case number dol flag g-100",
  "/case-search": "search find case employer firm without number",
  "/open-data": "open data download csv json dataset bulk licence license cc-by bulletin history",
  "/perm-cities": "city cities town metro worksite location",
  "/perm-industries": "industry industries naics sector",
  "/bright-outlook-jobs": "bright outlook fast growing fastest growing jobs occupations in demand onet o*net bls projections growth sponsorship h-1b perm",
  "/tools/job-change-check": "change jobs job change changing jobs switch employer new employer laid off layoff lost my job fired terminated h-1b transfer what happens to my green card ac21 portability supplement j same or similar 60 day grace period keep priority date retention i-140 withdrawn withdrawal revoked 180 days approval date exact day i-485 portable date",
  "/tools/n400-physical-presence": "n400 n-400 citizenship naturalization physical presence continuous residence travel trips abroad outside us days out of country 913 548 6 months one year break",
  "/tools/uscis-case-inquiry": "uscis case inquiry outside normal processing time when can i ask e-request service request congressional inquiry ombudsman mandamus i-485 i-140 i-765 n-400 how long 93% receipt date",
  "/tools/ead-extension": "ead work permit automatic extension renewal h-4 ead h4 ead spouse h-4 work permit c26 i-765 processing time",
  "/soc-codes": "soc code occupation code job title lookup onet o*net 15-1252 occupational classification",
  "/perm-countries": "country countries citizenship nationality birth",
  "/perm-by-state": "state states worksite location",
  "/perm-queue#today": "perm today decided decisions how many count updates approvals approved certified denied withdrawn yesterday daily what moved news latest",
  "/perm-decision-activity": "decided decisions day certified denied withdrawn",
  "/perm-queue#filings": "filed today yesterday daily new filings how many filed received per day lca wage request",
  "/pwd-cases": "prevailing wage request p-100 pwd",
  "/lca-cases": "lca h-1b labor condition i-200",
  "/seasonal-cases": "h-2a h-2b h2a h2b cw-1 cw1 seasonal farm agricultural temporary h-300 h-400 p-400 p-500 jo-a-300 c-500 job order northern mariana board decided today each day wait how long wage request filing month",
  "/opt-employers": "opt stem opt cpt f-1 student students practical training sevis ice",
  "/tools/green-card-timeline": "green card planner plan timeline every step dates how long when will i get my green card cost fees total perm i-140 i-485 premium processing",
  "/tools/i485-queue-position": "green card line place in line queue ahead of me how many years wait backlog priority date calculator is my priority date current visa bulletin calculator cutoff final action dates for filing chart retrogression i-485 queue position pending inventory when will my date be current eb-2 eb-3 india china",
  "/sponsor-finder": "sponsor sponsors green card employer employers find search filter job occupation state industry wage salary timing transfer cap-exempt open jobs hiring now openings vacancies job posting visa sponsorship",
  "/today": "today now everything board dashboard overview summary hub data live data datasets every page all data all steps wage request pwd perm i-140 i140 visa bulletin cutoff where line stands growing shrinking moved forward back retrogression status",
  "/perm-by-the-numbers": "numbers statistics stats totals counts data pending waiting on hold holds decisions per day new filings jobs crew member new employers sponsors rfi wage requests visa bulletin archive press visa class h-1b share of workers",
  "/badges": "badge badges embed embeddable widget iframe case status box on my website",
  "/perm-recruitment": "recruitment sunday ad ads advertisement newspaper newspapers job order notice of filing additional steps professional journal timing",
  "/perm-case-alerts": "email alerts notification notify me track perm case status updates changes watch my case filing month visa bulletin employer follow free telegram browser push uscis receipt block",
  "/uscis-decisions": "uscis approvals approved today approval denials denied rfe evidence requests decided decisions daily by day by form service center i-485 i-140 i-765 i-130 receipt month",
  "/for-attorneys": "attorney attorneys lawyer lawyers paralegal law firm case management check spreadsheet excel csv case list deadlines reminders calendar h-1b h1b h-2a h2a h-2b h2b case tracking share case with client client view read-only",
  "/immigration-judges": "judge judges eoir asylum grant rate denial rate decisions in absentia removal court",
  "/immigration-appeals": "bia appeal appeals board of immigration appeals eoir how long wait time pending backlog appeal immigration judge decision remand remanded dismissed affirmed bond appeal motion to reopen reconsider i-130 denied denial eoir-26 eoir-29 detained removal order",
  "/border-wait-times": "border wait times crossing crossings port of entry how long lanes open now usual cars pedestrian walking trucks sentri nexus ready lane fast cbp canada mexico bridge tunnel thousand islands alexandria bay lansdowne pacific highway blaine surrey peace arch point roberts delta lewiston queenston buffalo fort erie rainbow niagara falls whirlpool calais ferry st stephen international avenue milltown champlain lacolle derby line 91 stanstead ambassador detroit windsor gordie howe tunnel highgate springs saint armand houlton woodstock frances jackman armstrong lynden aldergrove madawaska edmundston massena cornwall norton stanhope ogdensburg prescott pembina emerson blue water port huron sarnia sault ste marie sumas abbotsford sweetgrass coutts andrade algodones brownsville b m matamoros gateway indios lucio blanco veterans americas el paso ciudad juarez del norte stanton street ysleta hancock porvenir calexico east mexicali west columbus puerto palomas rio acuna douglas agua prieta eagle pass piedras negras ii anzalduas mission reynosa hidalgo pharr laredo nuevo colombia solidarity world trade lukeville sonoyta tornillo guadalupe naco nogales deconcini mariposa morley gate otay mesa san diego tijuana donna bravo progreso grande city camargo roma miguel aleman luis colorado ysidro cross border xpress pedwest presidio ojinaga santa teresa jeronimo tecate",
  "/border-encounters": "border encounters cbp border patrol apprehensions crossings migrants southwest border northern border mexico canada families unaccompanied children by country by state monthly statistics",
  "/airport-wait-times": "airport immigration customs passport control wait times queue line how long at the airport cbp arrivals jfk sfo lax ord ewr iad sea dfw atl bos mia iah new york san francisco los angeles chicago newark dulles seattle dallas atlanta boston miami houston global entry regular line",
  "/ice-detention": "ice detention detained detainees immigration jail detention center facility facilities how many people held average daily population adp length of stay cbp border patrol arrests criminal history",
  "/immigration-courts/explore": "immigration court decisions eoir data explore explorer raw data download csv by court by judge by year by nationality country detained custody released lawyer attorney representation represented in absentia removal relief voluntary departure terminated case type credible fear outcome outcomes compare judges courts every case list of cases one by one pending waiting cases next hearing date hearing dates",
  "/perm-layoff-disclosures": "layoff layoffs laid off reduction rif disclosed reported question g12 item 12 656.17(k) six months notify consider employers microsoft perm application",
  "/h1b-cap-exempt-employers": "h-1b h1b cap exempt cap-exempt employers universities colleges nonprofit research no lottery acwia year round hire",
  "/law-firm-rankings": "law firm rankings top immigration lawyers attorneys biggest busiest firms perm h-1b h1b lca by state fiscal year fragomen",
  "/h1b-employers": "h-1b h1b top employers sponsors biggest largest busiest companies ranking lca uscis data hub approvals by state",
  "/lca-wage-sources": "prevailing wage source survey oes radford aon mercer willis towers watson cba union h-1b lca",
  "/uscis-case-statuses": "uscis case status meaning what does my status mean case was received actively reviewed approved rfe denied rejected card produced",
  "/uscis-receipt-blocks": "receipt block blocks ioe paper eac wac lin src msc nbc ysc lockbox service center uscis processing which block approvals i-485 i485 i-765 ead i-131 sample case status",
  "/uscis-first-in-first-out": "first in first out fifo order received queue skipped why approved before me later filers newer cases still waiting odds chance my month i-485 i-130 n-400 i-140 i-765",
  "/uscis-rfe-rates": "rfe request for evidence rate rates h-1b h1b l-1 l1 o-1 tn h-2a h-2b i-129 uscis denial",
  "/visa-wait-times": "visa appointment interview wait time times consulate embassy stamping h-1b h1b l-1 f-1 b1 b2 visitor student india hyderabad chennai mumbai new delhi kolkata",
  "/nvc-processing-times": "nvc processing times national visa center timeframes time frame how long wait time case creation document review documentarily qualified complete dq backlog public inquiry response welcome letter ds-260 ds260 ceac this week",
  "/ceac-visa-status": "ceac visa status check consular electronic application center nvc case number invoice id refused ready at nvc issued in transit expiring administrative processing ds-160 ds160 ds-260 ds260 my visa status embassy consulate",
  "/221g-administrative-processing": "221g 221(g) administrative processing refused ceac status visa on hold social media screening online presence review h-1b h1b h-4 h4 passport returned back stamping dropbox",
  "/visa-refusals": "visa refusal refusals refused denied denial ineligible ineligibility grounds public charge 212(a)(4) 221(g) 214(b) administrative processing statistics overcome waiver consulate",
  "/consular-posts": "consulate consulates embassy embassies post nvc scheduling interview immigrant visa issued h-1b h1b l-1 l1 k-1 k1 fiance fiancee work visas",
  "/uscis-processing-times": "uscis processing time times median wait form i-140 i-485 i-765 i-131 ead advance parole daca deferred action i-821d",
  "/tools/h1b-lottery-odds-calculator": "h-1b h1b lottery registration cap selection odds chance wage level weighted",
  "/perm-employers/under-review": "perm on hold held rfi audit appeals census suspended suspension suspensions employers list company check 180 days 656.31",
  "/perm-employers/compare": "compare sponsors side by side",
  "/compare/uscis-apps": "uscis case tracker app apps best android iphone free spanish no account receipt status compare",
  "/compare": "alternative alternatives free android iphone ios app apps case tracker trackers comparison vs versus best uscis app",
  "/layoffs": "warn layoff notices",
  "/debarments": "debarred barred banned sponsors",
  "/debarments/settlements": "settlement settlements suspended suspension suspensions justice department fine penalty sponsors",
  "/uscis-silent-updates": "silent update updates su soft touch api update fta0 fta1 how often how long what comes next approval account updates codes office category country",
  "/uscis-account-reader": "uscis account updates codes silent update reader fta0 fta1 iaf fj h008 ik ik1 ika lda imag fnb hg iaa ifa ft0 qb1 as002 hold transfer what does my code mean every code list event code case history api movement",
  "/green-card-timelines": "i-140 i-485 timeline timelines share my timeline add my dates community reports rfe premium ead advance parole biometrics interview field office service center silent update account update fta0 iaf fj h008 ik1 code i-485j supplement j people with my priority date same priority date pd cohort who has my pd",
  "/developers": "api developer developers key json openapi integration immigration data webhooks",
  "/developers/mcp": "mcp server claude cursor chatgpt assistant connector ai tools immigration",
  "/status": "status uptime down is it down outage working running up data freshness fresh stale late overdue last updated sources",
  "/api-terms": "api terms license licence rules",
  "/app": "app install download add to home screen iphone ipad android phone mobile computer desktop mac windows pwa web app icon shortcut",
  "/extension": "chrome extension browser add-on plugin linkedin indeed glassdoor handshake wellfound dice job posting sponsor h-1b uscis account myuscis my uscis read my account silent update",
  "/email-preferences": "unsubscribe alerts notifications",
  "/reviews": "reviews review testimonials rating ratings stars feedback what people say",
  "/perm-employers/browse": "browse alphabetical index employers companies sponsors",
  "/perm-attorneys/browse": "browse alphabetical index attorneys law firms counsel",
  // The salary explorer joined /perm-wages (Nov 24 2026): its words find the page that now holds its filters.
  "/perm-wages": "salary explorer salaries pay offered wage by state by year filter occupation percentile median ladder",
  "/perm-wages/browse": "browse alphabetical index occupations job titles soc wages",
  "/soc-codes/browse": "browse alphabetical index job titles soc codes occupation codes a to z",
};

/** The words for a form page's premium section: how fast premium cases are decided, the clock met and missed. */
const PREMIUM_WORDS =
  "premium processing premium i-907 i907 premium clock how long premium takes business days decided met missed refund refunded premium fee request for evidence rfe";

/** Pages reached by name that no menu group holds. */
const OTHER_GO_TO = [
  "/for-attorneys",
  "/for-employers",
  "/open-data",
  "/badges",
  "/developers",
  "/developers/mcp",
  "/status",
  "/api-terms",
  "/app",
  "/extension",
  "/email-preferences",
  "/press",
  "/reviews",
  "/compare",
  "/compare/uscis-apps",
  "/contact",
  "/perm-employers/browse",
  "/perm-attorneys/browse",
  "/perm-wages/browse",
  "/soc-codes/browse",
];

/** USCIS's quarterly lines with no form page, each with the words people would type for it. */
const HUB_ONLY_FORMS: readonly (readonly [string, string])[] = [
  ["I-870", "i-870 i870 credible fear determination"],
  ["I-881", "i-881 i881 nacara suspension of deportation cancellation of removal"],
  ["I-899", "i-899 i899 reasonable fear determination"],
  ["I-924", "i-924 i924 regional center designation"],
  ["I-956G", "i-956g i956g regional center annual statement"],
  ["I-956H", "i-956h i956h regional center bona fides"],
  ["I-956K", "i-956k i956k regional center promoters registration"],
  ["I-941", "i-941 i941 entrepreneur parole"],
  ["DS-230", "ds-230 ds230 immigrant visa application"],
];

/**
 * Features that live inside a page, under the words people type for them: each opens where it's switched on or used
 * (an account page asks for sign-in first).
 */
const FEATURES: readonly { href: string; name: string; keywords: string }[] = [
  { href: "/settings?tab=numbers", name: "All your case and receipt numbers", keywords: "my case numbers receipts list alerts on off remove number saved numbers followed" },
  { href: "/settings?tab=calendar-sync", name: "Calendar sync", keywords: "google calendar sync deadlines to my calendar outlook apple ics calendar address feed" },
  { href: "/settings?tab=api-keys", name: "Webhooks and API keys", keywords: "webhook webhooks signed events sent to my server api key keys" },
  { href: "/settings?tab=support", name: "Export your data or delete your account", keywords: "export csv json download my data backup delete my account remove account deletion erase" },
  { href: "/settings?tab=notifications", name: "Reminders and the weekly summary", keywords: "weekly case summary monday digest deadline reminders email push notifications quiet hours" },
  { href: "/settings?tab=profile", name: "Hide client details for screen sharing", keywords: "screen sharing share screen privacy mask blur hide client names" },
  { href: "/dashboard", name: "Passport, I-94 and visa stamp dates", keywords: "passport expiry expiration date renewal i-94 i94 visa stamp end date document dates reminder" },
  { href: "/cases", name: "Share a case with a client", keywords: "client link share case with client read only view" },
  { href: "/accessibility#dark-mode", name: "Dark mode: the switch is at the foot of every page", keywords: "dark mode light mode theme night colours colors switch" },
];

export function staticIndex(): SiteIndexEntry[] {
  const out: SiteIndexEntry[] = [];
  const add = (p: SitePage, group: string, base = "") => {
    const aliases = [...(QUESTIONS.get(p.href) ?? []), ...(SEARCHED_AS[p.href] ?? [])];
    out.push({
      label: PAGE_NAMES.get(p.href) ?? p.name,
      href: p.href,
      group,
      keywords: `${base} ${PAGE_KEYWORDS[p.href] ?? ""}`.trim(),
      ...(aliases.length ? { aliases } : {}),
      ...(MAIN_JOBS.includes(p.href) ? { main: true } : {}),
    });
  };
  for (const p of Object.values(HEADER_PAGES)) add(p, "Go to");
  for (const s of SECTIONS) add(s, s.group, s.tool ? "calculator estimate" : "data statistics");
  for (const p of LEARN_PAGES) add(p, "Learn");
  for (const href of OTHER_GO_TO) {
    const name = PAGE_NAMES.get(href);
    if (name) add({ href, name }, "Go to");
  }
  // Every other page the map names (the hubs, the legal pages, the bulletin's
  // tabs), so search reaches every page that has a name.
  for (const [href, name] of PAGE_NAMES) {
    if (href !== "/" && href !== "/login" && href !== "/signup") add({ href, name }, "Go to");
  }
  // One page per USCIS form, under the name people search for ("i-485 processing time"). A form USCIS sells premium
  // for carries its premium section's words too ("i-129 premium processing", "premium refund").
  for (const f of FORM_PAGES) {
    const words = offersPremium(f.form) ? `${f.terms} ${PREMIUM_WORDS}` : f.terms;
    add({ href: `/uscis-processing-times/${f.slug}`, name: `${f.form} processing time` }, "USCIS processing times", words);
  }
  // Each form's case status tracker, under the words people type ("ead case status", "green card tracker").
  for (const f of TRACKER_FORMS) {
    const said = (FORM_SAID[f] ?? []).join(" ");
    add({ href: trackerHref(f)!, name: `${f} case status` }, "USCIS case status", `${f.toLowerCase()} ${f.replace("-", "").toLowerCase()} ${said} case status tracker receipt tracker status check`);
  }
  // The forms USCIS counts each quarter that have no page of their own: each opens its rows in the one search.
  for (const [form, words] of HUB_ONLY_FORMS) {
    add({ href: searchRows("uscis-form-quarters", { form }), name: `${form} filings and decisions` }, "USCIS processing times", words);
  }
  // The month so far for each form a filing month can be followed for ("i-485 approvals this month").
  for (const f of MONTH_FORMS) {
    add({ href: `/uscis-decisions/${f.toLowerCase()}`, name: `${f} approvals this month` }, "USCIS decisions by day", "approved monthly pace so far trend trends weekly daily december january filing month being approved now whose turn");
  }
  // One page per USCIS office, under the words people type ("hartford field office", "nbc i-485").
  for (const o of USCIS_OFFICES) {
    const center = isCenter(o);
    add(
      { href: `/i485-by-field-office/${o.slug}`, name: center ? `${o.name}: I-485 processing time` : `${o.name} field office: I-485 processing time` },
      "USCIS offices",
      `${o.code} ${o.state} uscis ${center ? "service center" : "field office fo"} i-485 i485 pending approved timeline timelines biometrics interview how long`,
    );
  }
  // The N-400 at each field office ("chicago n-400 processing time", "citizenship wait in tampa").
  for (const o of FIELD_OFFICES) {
    add(
      { href: `${N400_OFFICES_PATH}/${o.slug}`, name: `N-400 processing time: ${o.name} field office` },
      "USCIS offices",
      `${o.code} ${o.state} uscis field office fo n-400 n400 citizenship naturalization interview oath how long wait when decided estimate`,
    );
  }
  // Each airport's passport control waits ("jfk customs wait time", "orlando airport immigration line"); the subject
  // comes first, so a bare city's name still opens its USCIS office.
  for (const a of AIRPORTS) {
    add({ href: airportHref(a.code), name: `Airport wait times: ${airportNamed(a)}` }, "Airports", `${a.code} ${a.city} ${a.state} ${a.words} airport customs immigration passport control line how long arrivals wait time`);
  }
  // The places USCIS posts times for outside the quarterly file ("scops processing time", "ipo eb-5").
  for (const code of IMMIGRATION_STATES) {
    const name = US_STATE_NAMES[code]!;
    add(
      { href: immigrationStatePath(code), name: `${name}: immigration offices and courts` },
      "USCIS offices",
      `${code} ${name} uscis field office immigration court asylum office n400 i485 wait serves my state`,
    );
  }
  // One page a center ("nebraska service center processing time", "which service center has my case").
  add({ href: SERVICE_CENTERS_PATH, name: "USCIS service centers: which one has my case?" }, "USCIS offices", "service center receipt number lin src wac eac ysc msc nbc ioe processing time which has my case");
  for (const c of CENTERS) {
    add(
      { href: `${SERVICE_CENTERS_PATH}/${c.slug}`, name: `${c.name} processing times` },
      "USCIS offices",
      `${c.code} ${centerLetters(c).join(" ")} uscis processing time i-140 i-129 i-765 i-130 how long receipt`,
    );
  }
  for (const o of POSTED_PLACES) {
    add({ href: `/i485-by-field-office/${o.slug}`, name: `${o.name}: posted times` }, "USCIS offices", `${o.code} uscis processing time posted forms how long`);
  }
  // One page per review stage, under the words people type ("perm reconsideration how long", "rfi issued wait").
  for (const s of reviewStages()) {
    add(
      { href: `/perm-rfi-audit/${s.slug}`, name: `PERM ${stageInSentence(s.status)}: how long cases wait` },
      "RFIs, audits and appeals",
      `${s.status.toLowerCase()} perm status how long wait waiting time processing time cases answered appeal rfi audit`,
    );
  }
  for (const f of FEATURES) add({ href: f.href, name: f.name }, "Your account and tools", f.keywords);
  // One row per page: a page in two lists keeps its first, most specific group, and the words of every list it's in
  // (the I-485 page is a data section and a form page; dropping the second row lost "adjustment of status").
  const byHref = new Map<string, SiteIndexEntry>();
  for (const e of out) {
    const kept = byHref.get(e.href);
    if (!kept) {
      byHref.set(e.href, { ...e });
      continue;
    }
    const words = new Set(kept.keywords.split(/\s+/).filter(Boolean));
    const more = e.keywords.split(/\s+/).filter((w) => w && !words.has(w));
    if (more.length) kept.keywords = `${kept.keywords} ${more.join(" ")}`.trim();
  }
  return [...byHref.values()];
}
