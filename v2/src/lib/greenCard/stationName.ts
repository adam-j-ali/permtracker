/**
 * A road step's name as the signed-in pages print it. The last station is the card itself: the road's own name for it
 * repeats the two words every page is already headed by. Emails keep the road's name.
 */
export const stationName = (s: { id: string; name: string }): string => (s.id === "card" ? "The card" : s.name);
