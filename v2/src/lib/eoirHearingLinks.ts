/**
 * How to join an immigration court hearing by video or phone: perm_docs['eoir_hearing_links'], written each day by
 * scripts/ingest_eoir_hearing_links.py from EOIR's hearing directory (its docstring says what each field is). Pure, so
 * the court page and its tests share it.
 */

export interface HearingJudge {
  /** As EOIR prints it, with its title ("ACIJ Irene C. Feldman") and without its judge code. */
  name: string;
  /** EOIR's judge code from the bracket after the name, when it prints one. */
  code: string | null;
  /** What EOIR adds after the name ("Currently detailed as a Temporary Appellate Immigration Judge"). */
  note: string | null;
  /** The judge's Webex room. */
  link: string | null;
  /** The access code for joining by phone, in EOIR's groups ("2827 224 8972"). */
  access_code: string | null;
}

export interface HearingCourt {
  /** EOIR's name for the court on the directory ("Memphis Immigration Court - Louisville"). */
  name: string;
  state: string;
  /** The court's own EOIR page, when the directory links one. */
  page: string | null;
  /** The base city codes of EOIR's case file whose pages carry this court's judges. */
  codes: string[];
  judges: HearingJudge[];
}

export interface HearingLinksDoc {
  /** The Eastern day the directory was read. */
  read_on: string;
  /** The directory's address. */
  source: string;
  /** The day EOIR says it updated the directory, when it says. */
  updated: string | null;
  /** The one number every telephonic hearing is joined from ("1-415-527-5035"). */
  dial_in: string;
  courts: HearingCourt[];
}

/** A room on EOIR's own Webex: the only kind of link a court page prints. */
const WEBEX_ROOM = /^https:\/\/eoir\.webex\.com\/meet\/[A-Za-z0-9._-]+$/;
const ACCESS_CODE = /^\d[\d ]*$/;
const DIAL_IN = /^1-(\d{3})-(\d{3})-(\d{4})$/;

/** The link when it opens a room on EOIR's own Webex, over https; null for anything else. */
export function webexHref(link: string | null | undefined): string | null {
  return typeof link === "string" && WEBEX_ROOM.test(link) ? link : null;
}

/** A link's words: where it goes, without the scheme ("eoir.webex.com/meet/IJ.Duvall"). */
export function webexText(href: string): string {
  return href.replace(/^https:\/\//, "");
}

/** The dial-in number as a phone link ("tel:+14155275035"); null when it isn't a US number in EOIR's form. */
export function telHref(dialIn: string): string | null {
  const m = DIAL_IN.exec(dialIn.trim());
  return m ? `tel:+1${m[1]}${m[2]}${m[3]}` : null;
}

/**
 * The EOIR courts whose judges a court page carries, by its base city code, each with the judges a reader can join: a
 * room on EOIR's Webex or a phone access code. Empty when EOIR lists none for the code, so the page leaves the section
 * out.
 */
export function hearingCourtsFor(doc: HearingLinksDoc | null, code: string): HearingCourt[] {
  if (!doc || !Array.isArray(doc.courts)) return [];
  const want = code.trim().toUpperCase();
  return doc.courts
    .filter((c) => Array.isArray(c.codes) && c.codes.includes(want) && Array.isArray(c.judges))
    .map((c) => ({
      ...c,
      judges: c.judges
        .map((j) => ({
          ...j,
          link: webexHref(j.link),
          access_code: typeof j.access_code === "string" && ACCESS_CODE.test(j.access_code) ? j.access_code : null,
        }))
        .filter((j) => j.name.trim() !== "" && (j.link !== null || j.access_code !== null)),
    }))
    .filter((c) => c.judges.length > 0);
}
