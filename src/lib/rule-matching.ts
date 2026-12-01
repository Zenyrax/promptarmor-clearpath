// Shared by the browser (live warnings in the submission form) and the server
// (the checks shown on a request). No server-only imports here.

export type CopyRule = {
  id: string;
  phrase: string;
  description: string;
};

export const MAX_PHRASE_LENGTH = 200;
export const MAX_RULE_DESCRIPTION_LENGTH = 500;

/**
 * Lower-cases, straightens curly quotes and collapses whitespace, so a phrase
 * still matches when the copy capitalises it differently, wraps it across
 * lines, or was pasted from a word processor.
 */
function normalize(text: string) {
  return text
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

export function copyContains(copy: string, phrase: string) {
  return normalize(copy).includes(normalize(phrase));
}

/** The rules whose phrase does not appear anywhere in the copy. */
export function findMissingRules<T extends { phrase: string }>(
  copy: string,
  rules: T[],
): T[] {
  const normalized = normalize(copy);
  return rules.filter((rule) => !normalized.includes(normalize(rule.phrase)));
}
