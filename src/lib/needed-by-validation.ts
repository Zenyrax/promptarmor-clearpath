import "server-only";
import { z } from "zod";
import { earliestToday } from "./needed-by";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A launch date in a request body: "YYYY-MM-DD". Checked by `checkNeededBy`. */
export const neededBySchema = z
  .iso.date("Enter the launch date as YYYY-MM-DD.")
  .optional();

/**
 * For `.superRefine` on a request body. Sending a request needs a launch date
 * that has not passed; a draft may leave it out or keep an old one.
 *
 * "Passed" is judged generously: any date that is still today somewhere in
 * the world is accepted, since the server does not know the user's zone.
 */
export function checkNeededBy(
  value: { neededBy?: string },
  sending: boolean,
  ctx: z.RefinementCtx,
) {
  if (!sending) return;
  if (!value.neededBy) {
    ctx.addIssue({
      code: "custom",
      message: "Enter the date this needs to go live.",
      path: ["neededBy"],
    });
  } else if (
    // A malformed date is already reported by neededBySchema.
    ISO_DATE.test(value.neededBy) &&
    value.neededBy < earliestToday()
  ) {
    ctx.addIssue({
      code: "custom",
      message: "The launch date has passed. Choose a new one.",
      path: ["neededBy"],
    });
  }
}
