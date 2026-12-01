import "server-only";
import { z } from "zod";
import {
  MAX_PHRASE_LENGTH,
  MAX_RULE_DESCRIPTION_LENGTH,
} from "./rule-matching";

/** The phrase and explanation fields, shared by creating and editing a rule. */
export const ruleTextFields = {
  phrase: z
    .string("Enter the phrase the copy must contain.")
    .trim()
    // Matching ignores runs of whitespace, so store the phrase the same way.
    .transform((phrase) => phrase.replace(/\s+/g, " "))
    .pipe(
      z
        .string()
        .min(1, "Enter the phrase the copy must contain.")
        .max(
          MAX_PHRASE_LENGTH,
          `A phrase can be at most ${MAX_PHRASE_LENGTH} characters.`,
        ),
    ),
  description: z
    .string()
    .trim()
    .max(MAX_RULE_DESCRIPTION_LENGTH, "The explanation is too long.")
    .default(""),
};
