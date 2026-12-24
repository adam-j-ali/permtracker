import type { VisaStatusTone } from "@convex/lib/visaStatus";

/** Each visa status tone's ground, light then dark, and its word: the colour never says it alone. */
export const VISA_TONE_GROUND: Record<VisaStatusTone, string> = {
  wait: "bg-[#FFF3CC] dark:bg-[#38321A]",
  act: "bg-[#DDEBFF] dark:bg-[#1B2A40]",
  good: "bg-[#DDF2E8] dark:bg-[#17322A]",
  bad: "bg-[#FBE3DF] dark:bg-[#3B1F1B]",
};
export const VISA_TONE_WORD: Record<VisaStatusTone, string> = { wait: "Wait", act: "Your turn", good: "Done", bad: "Closed" };
