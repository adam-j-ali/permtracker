/** The search box of a list page, said once: the list's own page and its A to Z both draw it. */
export const LIST_SEARCH = {
  employer: {
    title: "Find an employer",
    button: "Search",
    action: "/perm-employers#all",
    placeholder: "Microsoft, Infosys...",
    note: "Every sponsor, including ones whose cases DOL hasn't published yet. Open one to follow it by email.",
  },
  attorney: {
    title: "Filter law firms",
    action: "/perm-attorneys#all",
    placeholder: "Fragomen, Berry Appleman",
    note: "The start of the name is enough, and a firm DOL spells several ways counts once.",
  },
} as const;
