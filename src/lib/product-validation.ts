import "server-only";
import { z } from "zod";
import {
  MAX_PRODUCT_DESCRIPTION_LENGTH,
  MAX_PRODUCT_NAME_LENGTH,
} from "./product-types";

/** The name and description fields, shared by creating and editing. */
export const productName = z
  .string("Name the product.")
  .trim()
  .min(1, "Name the product.")
  .max(
    MAX_PRODUCT_NAME_LENGTH,
    `A name can be at most ${MAX_PRODUCT_NAME_LENGTH} characters.`,
  );

export const productDescription = z
  .string()
  .trim()
  .max(
    MAX_PRODUCT_DESCRIPTION_LENGTH,
    `A description can be at most ${MAX_PRODUCT_DESCRIPTION_LENGTH} characters.`,
  );

export const DUPLICATE_NAME_MESSAGE =
  "A product with this name already exists.";
