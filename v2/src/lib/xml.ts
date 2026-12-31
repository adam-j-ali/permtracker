/** Text made safe inside an XML element or attribute: the feeds (/feed.xml, /policy-changes/feed.xml and atom.xml). */
export function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

