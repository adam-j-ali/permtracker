import type { SavedFactUse } from "@convex/lib/savedFactUses";

/**
 * The words for each new use of saved facts (convex/lib/savedFactUses.ts): the question put once inside its feature,
 * the line that says what it takes, and the switch's name in Settings.
 */
export const SAVED_FACT_WORDS: Readonly<Record<SavedFactUse, { question: string; how: string; setting: string }>> = {
  opt: {
    question: "Email me before my OPT dates?",
    how: "We'd use the OPT dates you've saved for reminders and for any calendar you've connected.",
    setting: "OPT dates in reminders and calendars",
  },
  n400: {
    question: "Remind me before the first day I can file the N-400?",
    how: "We'd use the green card dates you've saved for reminders and for any calendar you've connected.",
    setting: "First day to file the N-400 in reminders and calendars",
  },
  inquiry: {
    question: "Email me when I can ask USCIS about a late case?",
    how: "We'd compare the receipt date with the date USCIS posts.",
    setting: "An email when you can ask USCIS about a late case",
  },
  firmName: {
    question: "Show your firm's name on the cases you share?",
    how: "Your clients would see the name from your firm's page.",
    setting: "Your firm's name on cases you share",
  },
  sharedVisa: {
    question: "Show whether a visa number is available on the cases you share?",
    how: "We'd work it out from the country of birth on each case, and never show the country.",
    setting: "Whether a visa number is available, on cases you share",
  },
  roadDays: {
    question: "Remind me before the dates on this case?",
    how: "We'd use the dates you've saved on a DACA, TPS or asylum case. Reminders come by email and in your notifications, and never go on a calendar outside this site.",
    setting: "Reminders of DACA, TPS and asylum dates",
  },
  consulateTimes: {
    question: "Show how long people waited at your consulate?",
    how: "We'd use the consulate you've saved to pick the reports to show here.",
    setting: "People's reported times at your consulate",
  },
  visaCount: {
    question: "Show how many visas were issued for your country lately?",
    how: "We'd use the country of birth on this case to pick the State Department's newest monthly count.",
    setting: "The State Department's visa count for your country",
  },
  relativeWindow: {
    question: "Show the last day to ask for asylum for your spouse or child?",
    how: "We'd count two years from the day asylum was granted on this case.",
    setting: "The last day to file an I-730 for a spouse or child",
  },
  appointments: {
    question: "Put this case's USCIS appointments on your calendar?",
    how: "We'd send the days you've saved for asylum fingerprints, asylum interviews and I-130 interviews, on every case you keep here. On your calendar an asylum one is titled as a USCIS appointment, and nothing says asylum.",
    setting: "Asylum and I-130 appointments on your calendar",
  },
  priorityOutside: {
    question: "Show your priority date in Telegram and the Chrome extension?",
    how: "We'd show the date your visa bulletin line is counted from, on the case it belongs to.",
    setting: "Your priority date in Telegram and the Chrome extension",
  },
  clientEstimates: {
    question: "Show when USCIS may decide each step on cases you keep for others?",
    how: "We'd count from the filing dates you've saved on them.",
    setting: "When USCIS may decide each step, on cases you keep for others",
  },
  employerWeek: {
    question: "Add your employers' week to your Monday email?",
    how: "It would say what DOL did that week with the cases of the employers you follow by email. If you manage cases for others, it would cover the employers on them too, found from their DOL case numbers.",
    setting: "Your employers' week in the Monday email",
  },
  asylumFee: {
    question: "Remind me before my annual asylum fee falls due?",
    how: "We'd count the day from the I-589 filing date you've saved. Reminders come by email and in your notifications.",
    setting: "Reminders of the annual asylum fee",
  },
  filingDayOutside: {
    question: "Show the last day to file your I-140 in Telegram?",
    how: "We'd count it from the day your PERM was certified and show it when you send /mine.",
    setting: "The last day to file your I-140, in Telegram",
  },
  visaIssued: {
    question: "Remind me to pay the immigrant fee and travel before my visa expires?",
    how: "We'd use the day your visa was issued and the day you entered the US. Reminders come by email and in your notifications.",
    setting: "Reminders after your immigrant visa is issued",
  },
  travelBan: {
    question: "Email me if a travel proclamation adds or removes my country?",
    how: "We'd use the country of citizenship on this case, or the country of birth if it has none. It comes by email and in your notifications.",
    setting: "News of a travel proclamation that adds or removes your country",
  },
  interviewsAgain: {
    question: "Email me when people report interviews at my consulate again?",
    how: "We'd use the consulate you've saved. It rests on people's own reports, and comes by email and in your notifications.",
    setting: "News that people report interviews at your consulate again",
  },
  nvcDay: {
    question: "Tell me when NVC reaches this case's day?",
    how: "We'd compare the day NVC received the case, or the day its DS-260 went in, with the dates the State Department posts each week. It comes once, by email and in your notifications. If you manage cases, your Monday summary also says how many are waiting there.",
    setting: "News that NVC has reached a case's day",
  },
  seasonalNext: {
    question: "Tell me when an application that may follow this filing shows up?",
    how: "We'd look in DOL's published records for the application that may follow it: once a wage is issued, or from the day a job order is filed. It comes in your notifications.",
    setting: "News of the application that may follow a wage request or job order",
  },
  permReviews: {
    question: "Count your audit and appeal days in the public wait times?",
    how: "We'd add the day an audit was answered, and the days a reconsideration or an appeal was asked for and answered, to figures over at least five cases. Never a name, employer or case number.",
    setting: "Audit, reconsideration and appeal days in the public wait times",
  },
  asylumWait: {
    question: "Show your asylum wait beside other people's?",
    how: "We'd count the days since your I-589 was filed and show them beside the waits from shared asylum timelines, on your case's page alone.",
    setting: "My asylum wait beside other people's",
  },
  todoReminders: {
    question: "Remind you about the to-dos you put on your cases?",
    how: "We'd put each one's words and day in your reminders, by email and push, and in your Monday email. On a private case, or one with a court date, they say only “Your to-do”.",
    setting: "Your to-dos in reminders and the Monday email",
  },
  accountUpdates: {
    question: "Count these updates in the public figures?",
    how: "We'd add each update's day, form and code to figures over at least five people, so everyone can see how often updates come and what follows. Never a name or a receipt number.",
    setting: "Your USCIS account's updates in the public figures",
  },
};
