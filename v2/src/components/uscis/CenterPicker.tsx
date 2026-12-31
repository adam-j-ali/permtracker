"use client";

import { IntentLink } from "@/components/ui/intent-link";
import { useState } from "react";

import { keepWhole } from "@/components/ui/keep-whole";
import { FIELD_BOX } from "@/lib/fieldBox";
import { IOE_SYSTEM } from "@convex/lib/receiptWords";

export interface PickerCenter {
  name: string;
  href: string;
}

/** A receipt's first three letters, and the center they name; null for IOE, which names none. */
export interface PickerLetters {
  letters: string;
  center: PickerCenter | null;
}

/** A form, and every center with a posted time for it; `shared` where USCIS posts one for all centers together. */
export interface PickerForm {
  form: string;
  centers: PickerCenter[];
  shared: boolean;
}

const links = (list: readonly PickerCenter[]) =>
  list.map((c, i) => (
    <span key={c.href}>
      {i === 0 ? "" : i === list.length - 1 ? " and " : ", "}
      <IntentLink href={c.href} className="link">
        {c.name}
      </IntentLink>
    </span>
  ));

/** Which center has a case: by the letters its receipt starts with, or by the form, as USCIS posts times for it. */
export function CenterPicker({ letters, forms, noticeLine }: { letters: readonly PickerLetters[]; forms: readonly PickerForm[]; noticeLine: string }) {
  const [prefix, setPrefix] = useState("");
  const [form, setForm] = useState("");
  const byLetters = letters.find((l) => l.letters === prefix);
  const byForm = forms.find((f) => f.form === form);
  return (
    <div className="max-w-3xl border-2 border-border bg-card p-4 sm:p-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        <label className="block text-base font-semibold">
          Your receipt starts with{" "}
          <select value={prefix} onChange={(e) => setPrefix(e.target.value)} className={`mt-1 block w-full ${FIELD_BOX}`}>
            <option value="">Pick three letters</option>
            {letters.map((l) => (
              <option key={l.letters} value={l.letters}>
                {l.letters}
              </option>
            ))}
          </select>
        </label>{" "}
        <label className="block text-base font-semibold">
          Or your form{" "}
          <select value={form} onChange={(e) => setForm(e.target.value)} className={`mt-1 block w-full ${FIELD_BOX}`}>
            <option value="">Pick a form</option>
            {forms.map((f) => (
              <option key={f.form} value={f.form}>
                {f.form}
              </option>
            ))}
          </select>
        </label>
      </div>{" "}
      <div aria-live="polite" className="text-base leading-relaxed">
        {byLetters ? (
          <p className="mt-4">
            {byLetters.center ? (
              <>
                {`${byLetters.letters} says the number came from the `}
                {links([byLetters.center])}
                {". It can't tell you where your case is now. "}
              </>
            ) : (
              `${byLetters.letters} means the number came from ${IOE_SYSTEM}, so it names no center. `
            )}
            {noticeLine}
          </p>
        ) : null}
        {byForm ? (
          <p className="mt-4">
            {byForm.centers.length > 0 ? (
              <>
                {keepWhole(`USCIS posts a time for the ${byForm.form} at `)}
                {links(byForm.centers)}
                {byForm.shared ? ", and one for all service centers together." : "."}
              </>
            ) : (
              keepWhole(`USCIS posts one ${byForm.form} time, for all service centers together, and none for a single center.`)
            )}{" "}
            {"Your form doesn't say which center has your case."}
          </p>
        ) : null}
      </div>
    </div>
  );
}
