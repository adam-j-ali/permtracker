/**
 * A name from DOL's H-1B files with its ampersand as a person writes it. Those files print some names already escaped
 * for a web page ("DELOITTE &amp; TOUCHE LLP"), a few of them twice over.
 */
export const plainAmpersands = (name: string): string => name.replace(/&(?:amp;)+/gi, "&");

// UTF-8 punctuation that DOL's files hold as if it were Windows-1252: an en dash arrives as three letters.
const MISREAD: Record<string, string> = { "â€“": "–", "â€”": "—", "â€™": "’", "â€˜": "‘", "â€œ": "“", "â€¦": "…" };

/** A job title from DOL's files with its punctuation as the employer typed it. */
export const plainPunctuation = (text: string): string => text.replace(/â€[“”™˜œ¦]/g, (m) => MISREAD[m] ?? m);
