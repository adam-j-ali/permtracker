/**
 * What the person is working toward, asked first in setup and on an empty road: it picks the road's steps
 * (myRoad.setGoal), so a self-petition, a family case or an asylum case never shows a wage request or PERM.
 */
export const GOAL_CHOICES = [
  { goal: "perm", label: "A green card through a job", hint: "Your PERM case (G-100-…), your wage request (P-100-…) or a USCIS receipt from your I-797 notice." },
  { goal: "niw", label: "A green card on my own: NIW", hint: "Your I-140 receipt, from your I-797 notice." },
  { goal: "eb1a", label: "A green card on my own: EB-1A", hint: "Your I-140 receipt, from your I-797 notice." },
  { goal: "family", label: "A green card through family", hint: "Your I-130 receipt, from your I-797 notice." },
  { goal: "asylum", label: "Asylum", hint: "Add your I-589's dates on your case after this; any USCIS receipt goes here." },
  // Each offered only while its switch is on (useOpenRoads: TPS_ROAD, DACA_ROAD, N400_ROAD, O1_ROAD, OPT_ROAD,
  // H4_ROAD, K1_ROAD, I751_ROAD): its Privacy Policy line ships with it.
  { goal: "tps", label: "Temporary Protected Status", hint: "Your I-821 receipt, from your I-797C notice." },
  { goal: "daca", label: "DACA", hint: "Your I-821D receipt, from your I-797C notice." },
  { goal: "n400", label: "U.S. citizenship", hint: "Your N-400 receipt, from your I-797C notice. Not filed yet? Your case shows when you can." },
  { goal: "o1", label: "An O-1", hint: "Your I-129 receipt, from the I-797C notice your employer or agent got." },
  { goal: "k1", label: "A K-1 fiancé(e) visa", hint: "The I-129F receipt, from the I-797 notice USCIS sent the citizen who filed." },
  { goal: "h4", label: "A work permit on an H-4", hint: "Your I-765 receipt, from your I-797C notice." },
  { goal: "opt", label: "OPT on an F-1", hint: "Your I-765 receipt, from your I-797C notice." },
  {
    goal: "i751",
    label: "Removing the conditions on my green card",
    hint: "Your I-751 receipt, from your I-797C notice. Not filed yet? Your case shows when your 90 days to file open.",
  },
  { goal: "other", label: "Another USCIS form", hint: "An I-90, I-131, I-539, N-600 and more. You pick the form next, then add its receipt." },
  { goal: "h1b", label: "An H-1B", hint: "Your LCA number (I-200-…) or your I-129 receipt." },
] as const;

export type Goal = (typeof GOAL_CHOICES)[number]["goal"];
