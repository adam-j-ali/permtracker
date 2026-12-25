/**
 * A name from DOL's H-1B files with its ampersand as a person writes it. Those files print some names already escaped
 * for a web page ("DELOITTE &amp; TOUCHE LLP"), a few of them twice over.
 */
export const plainAmpersands = (name: string): string => name.replace(/&(?:amp;)+/gi, "&");
