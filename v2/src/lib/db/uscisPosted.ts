import "server-only";

import { cache } from "react";

import type { PostedPoint } from "@/lib/postedDecided";
import type { PostedPair } from "@/lib/postedMoves";
import type { PostedReading } from "@/lib/postedOffices";
import type { PostedFormRow } from "@/components/uscis/PostedFormsTable";
import { parseUscisPosted, type UscisPosted } from "@/lib/uscisPosted";
import { one, rows } from "./client";

/**
 * perm_docs['uscis_posted_times'], written by scripts/ingest_uscis_posted_times.py twice a day. Null when the doc
 * doesn't exist yet or can't be parsed, and the pages then print the typed figures with the day they were read. A
 * failed read throws, so a page keeps its last good render instead of dropping to the typed figures for a day.
 */
export const getUscisPosted = cache(async (): Promise<UscisPosted | null> => {
  try {
    const r = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = 'uscis_posted_times'");
    return r ? parseUscisPosted(String(r.json)) : null;
  } catch (e) {
    if (/no such table/i.test(String(e))) return null;
    throw e;
  }
});

/**
 * One posted row's history (a form, a category, an office), every posting since March 2022, oldest first. The site
 * draws it for a field office's own family-based I-485 time (USCIS posts no employment-based time per office, only
 * one for all field offices together) and for the work permit and advance parole rows on the I-765 and I-131 pages.
 * One index seek on the table's key. A failed read throws.
 */
export const getPostedHistory = cache(async (form: string, subtype: string, office: string): Promise<[string, number][]> => {
  try {
    const got = await rows<{ published: string; posted: number | string }>(
      "SELECT published, posted FROM uscis_posted_times WHERE form = ? AND subtype = ? AND office = ? AND posted IS NOT NULL ORDER BY published",
      [form, subtype, office],
    );
    return got.map((r) => [String(r.published), Number(r.posted)]);
  } catch (e) {
    if (/no such table/i.test(String(e))) return [];
    throw e;
  }
});

/**
 * Every posting of one form since `from`, each category at each office: what was posted while a month's cases were
 * being filed (src/lib/postedDecided.ts). One seek on the table's key. A failed read throws.
 */
export const getPostedFormHistory = cache(async (form: string, from: string): Promise<PostedPoint[]> => {
  try {
    const got = await rows<{ subtype: string; office: string; published: string; posted: number | string }>(
      "SELECT subtype, office, published, posted FROM uscis_posted_times WHERE form = ? AND published >= ? AND posted IS NOT NULL",
      [form, from],
    );
    return got.map((r) => ({ subtype: String(r.subtype), office: String(r.office), published: String(r.published), months: Number(r.posted) }));
  } catch (e) {
    if (/no such table/i.test(String(e))) return [];
    throw e;
  }
});

/** A text column as text, or null when it's empty. libSQL may hand back any type. */
const textOf = (v: unknown): string | null => (v === null || v === undefined || String(v).trim() === "" ? null : String(v));

/**
 * One posted row's every posting at every office (a form's category), with USCIS's name for each office, and the date
 * of USCIS's newest posting of any form: the O-1 page draws each office's line from them, and calls an office current
 * only when it posted in that newest posting (src/lib/postedOffices.ts). One seek on the table's key, and the newest
 * date from its posting index. A failed read throws.
 */
export const getPostedReadings = cache(
  async (form: string, subtype: string): Promise<{ newest: string | null; readings: PostedReading[] }> => {
    try {
      const [got, latest] = await Promise.all([
        rows<{
          office: string;
          published: string;
          posted: number | string | null;
          posted_text: string | null;
          request_date: string | null;
          office_label: string | null;
        }>(
          `SELECT t.office, t.published, t.posted, t.posted_text, t.request_date, l.label AS office_label
             FROM uscis_posted_times t
             LEFT JOIN uscis_posted_labels l ON l.kind = 'office' AND l.code = t.office AND l.form = ''
            WHERE t.form = ? AND t.subtype = ?
            ORDER BY t.office, t.published`,
          [form, subtype],
        ),
        one<{ newest: string | null }>("SELECT MAX(published) AS newest FROM uscis_posted_times"),
      ]);
      return {
        newest: textOf(latest?.newest),
        readings: got.map((r) => {
          const months = r.posted === null || r.posted === undefined ? Number.NaN : Number(r.posted);
          return {
            office: String(r.office),
            officeLabel: textOf(r.office_label),
            published: String(r.published),
            months: Number.isFinite(months) ? months : null,
            postedText: textOf(r.posted_text),
            requestDate: textOf(r.request_date),
          };
        }),
      };
    } catch (e) {
      if (/no such table/i.test(String(e))) return { newest: null, readings: [] };
      throw e;
    }
  },
);

/**
 * The figures of the posting before USCIS's newest one, by `form|subtype|office`: one form's by the table's key, or every
 * form's by its posting index (about 900 rows). Null before a second posting. A failed read throws.
 */
export const getPostedBefore = cache(async (form: string | null): Promise<{ was: string; months: Map<string, number> } | null> => {
  const doc = await getUscisPosted();
  const days = doc ? [...doc.postings].sort() : [];
  const was = days[days.length - 2];
  if (!doc || !was || days[days.length - 1] !== doc.published) return null;
  const older = await rows<{ form: string; subtype: string; office: string; posted: number | string }>(
    `SELECT form, subtype, office, posted FROM uscis_posted_times WHERE ${form ? "form = ? AND " : ""}published = ? AND posted IS NOT NULL`,
    form ? [form, was] : [was],
  );
  return { was, months: new Map(older.map((r) => [`${r.form}|${r.subtype}|${r.office}`, Number(r.posted)])) };
});

/**
 * A form's posted times in USCIS's newest posting beside the posting before it, for the rows both carry
 * (src/lib/postedMoves.ts). Two seeks on the table's key. Null before a second posting. A failed read throws.
 */
export const getPostedPair = cache(async (form: string): Promise<PostedPair | null> => {
  const [doc, before] = await Promise.all([getUscisPosted(), getPostedBefore(form)]);
  if (!doc || !before) return null;
  return {
    on: doc.published,
    was: before.was,
    rows: doc.newest.flatMap((r) => {
      const was = before.months.get(`${r.form}|${r.subtype}|${r.office}`);
      return r.form === form && r.posted !== null && was !== undefined
        ? [{ subtype: r.subtype, office: r.office, label: r.label, officeLabel: r.officeLabel, now: r.posted, before: was }]
        : [];
    }),
  };
});

/**
 * The last figures USCIS posted at one office, under any code a source wrote for it: every row of its own newest
 * posting. A center that has stopped posting keeps those figures, always shown with their date. A failed read throws.
 */
export const getLastPosted = cache(async (codes: string): Promise<{ published: string; rows: PostedFormRow[] } | null> => {
  const list = codes.split(",");
  const marks = list.map(() => "?").join(", ");
  try {
    const got = await rows<{ form: string; subtype: string; published: string; posted: number | string | null; posted_text: string | null; label: string | null }>(
      `SELECT t.form, t.subtype, t.published, t.posted, t.posted_text, l.label
         FROM uscis_posted_times t
         LEFT JOIN uscis_posted_labels l ON l.kind = 'subtype' AND l.code = t.subtype AND l.form = t.form
        WHERE t.office IN (${marks}) AND t.published = (SELECT MAX(published) FROM uscis_posted_times WHERE office IN (${marks}))
        ORDER BY t.form, t.subtype`,
      [...list, ...list],
    );
    if (got.length === 0) return null;
    return {
      published: String(got[0]!.published),
      rows: got.map((r) => ({
        form: String(r.form),
        subtype: String(r.subtype),
        label: textOf(r.label),
        posted: r.posted === null ? null : Number(r.posted),
        postedText: textOf(r.posted_text),
      })),
    };
  } catch (e) {
    if (/no such table/i.test(String(e))) return null;
    throw e;
  }
});
