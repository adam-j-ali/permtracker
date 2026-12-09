import { SiteImage } from "@/components/ui/site-image";

/**
 * A step's own paperwork: the first page of the form the step is (ETA-9141, ETA-9089, I-140, I-485) or the card at
 * its end, as the agency prints it, credited. On each step page's "How this works"; the homepage's old road band
 * carried these until Dec 9 2026.
 */
export const FORM_PICTURES = {
  pwd: { src: "/images/road/eta-9141.webp", alt: "The first page of Form ETA-9141, Application for Prevailing Wage Determination", w: 560, h: 449, credit: "Form ETA-9141, from DOL's FLAG site" },
  perm: { src: "/images/road/eta-9089.webp", alt: "The first page of Form ETA-9089, Application for Permanent Employment Certification", w: 560, h: 449, credit: "Form ETA-9089, from DOL's forms page" },
  "I-140": { src: "/images/road/i-140.webp", alt: "The first page of Form I-140, Immigrant Petition for Alien Workers", w: 560, h: 449, credit: "Form I-140, from USCIS" },
  "I-485": { src: "/images/road/i-485.webp", alt: "The first page of Form I-485, Application to Register Permanent Residence or Adjust Status", w: 560, h: 449, credit: "Form I-485, from USCIS" },
  card: { src: "/images/road/green-card-specimen.webp", alt: "USCIS's specimen permanent resident card, marked SPECIMEN", w: 482, h: 306, credit: "USCIS's specimen green card" },
} as const;

export type FormPictureKey = keyof typeof FORM_PICTURES;

export function FormPicture({ form, title = "The form itself" }: { form: FormPictureKey; title?: string }) {
  const f = FORM_PICTURES[form];
  return (
    <figure className="max-w-sm">
      <h3 className="font-heading text-lg font-bold">{title}</h3>{" "}
      <SiteImage src={f.src} alt={f.alt} width={f.w} height={f.h} loading="lazy" className="mt-3 h-auto w-full border-2 border-foreground bg-card" />{" "}
      <figcaption className="mt-2 text-sm text-soft">{f.credit}</figcaption>
    </figure>
  );
}
