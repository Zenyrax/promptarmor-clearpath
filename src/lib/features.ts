/**
 * Compliance-managed "copy must contain this phrase" rules.
 *
 * Switched off for now: the AI pre-check judges submissions on its own, and
 * exact-phrase matching was not adding much on top of it. While this is
 * false the Rules page and its API answer "not found", the header link is
 * hidden, the submission form shows no required-phrase list or warning, and
 * request pages show no phrase checks. The rules already saved stay in the
 * database, so setting this back to true restores everything as it was.
 */
export const COPY_RULES_ENABLED = false;
