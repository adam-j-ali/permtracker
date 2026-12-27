/**
 * The road's stops by key (the homepage's road, the USCIS and visas hub, the hub's previews on /today): each step's name
 * and the question people ask most about it, which its figure answers. A plain module, so a part drawn in Storybook can
 * read it without the server readers beside the road.
 */
export const STOP: Record<string, { name: string; question: string }> = {
  h1b: { name: "H-1B", question: "How long does USCIS take to decide an H-1B petition?" },
  pwd: { name: "Wage request", question: "How long is DOL taking to issue a wage determination?" },
  perm: { name: "PERM", question: "How long is a PERM case taking now?" },
  i140: { name: "I-140", question: "How long does USCIS take to decide an I-140?" },
  bulletin: { name: "Visa bulletin", question: "Did the employment dates move this month?" },
  i485: { name: "I-485", question: "How many employment I-485s is USCIS holding?" },
  consular: { name: "NVC, consulate", question: "Are consulates scheduling employment interviews on time?" },
  "uscis-day": { name: "USCIS today", question: "How many USCIS cases moved on the newest day?" },
};
