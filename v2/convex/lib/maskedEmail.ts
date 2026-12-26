/** An address shown to someone who may not be its owner: its first letter and its domain, "j•••@example.com". */
export function maskedEmail(email: string): string {
  const at = email.lastIndexOf("@");
  return at > 0 ? `${[...email][0]}•••${email.slice(at)}` : "•••";
}
