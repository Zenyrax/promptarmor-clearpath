import "server-only";
import { z } from "zod";
import {
  MAX_TEMPLATE_BODY_LENGTH,
  MAX_TEMPLATE_NAME_LENGTH,
} from "./template-types";

/** The name and wording fields, shared by creating and editing a template. */
export const templateTextFields = {
  name: z
    .string("Give the template a name.")
    .trim()
    .min(1, "Give the template a name.")
    .max(
      MAX_TEMPLATE_NAME_LENGTH,
      `A name can be at most ${MAX_TEMPLATE_NAME_LENGTH} characters.`,
    ),
  body: z
    .string("Write the template.")
    .trim()
    .min(1, "Write the template.")
    .max(MAX_TEMPLATE_BODY_LENGTH, "The template is too long."),
};
