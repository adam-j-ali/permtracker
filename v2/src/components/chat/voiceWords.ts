/**
 * What speech recognition gets wrong that a PERM user says often: it hears the form number 9089 as a clock time or as
 * digits spelled out. Put right only straight after "ETA", so a time or a count said elsewhere stays as said.
 */
const ETA_9089 = /\beta[\s-]*(?:9:00\s*89|90\s*:\s*89|90\s+89|nine\s+(?:oh|o|zero)\s+eight\s+nine)\b/gi;

export const putFormNumbersRight = (transcript: string): string => transcript.replace(ETA_9089, "ETA 9089");
