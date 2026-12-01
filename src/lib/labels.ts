import type {
  Channel,
  ProductType,
  ReviewStatus,
  UserRole,
} from "@/db/schema";

export const STATUS_LABELS: Record<ReviewStatus, string> = {
  draft: "Draft",
  pending: "Pending review",
  in_review: "In review",
  changes_requested: "Changes requested",
  approved: "Approved",
  rejected: "Rejected",
};

export const PRODUCT_TYPE_LABELS: Record<ProductType, string> = {
  credit_card: "Credit card",
  personal_loan: "Personal loan",
  mortgage: "Mortgage prequalification",
};

export const CHANNEL_LABELS: Record<Channel, string> = {
  email: "Email",
  social: "Social media",
  display: "Display or banner ads",
  search: "Search ads",
  affiliate: "Affiliate partner",
  website: "Website or landing page",
  direct_mail: "Direct mail",
  other: "Other",
};

export const ROLE_LABELS: Record<UserRole, string> = {
  marketer: "Marketing",
  compliance: "Compliance",
};

function dateTimeFormat(timeZone: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  });
}

/**
 * Formats in the given IANA time zone, e.g. "America/New_York". Without one,
 * or with one this runtime does not recognise, formats in UTC and says so.
 */
export function formatDateTime(date: Date, timeZone?: string) {
  if (timeZone) {
    try {
      return dateTimeFormat(timeZone).format(date);
    } catch {
      // Unknown zone name: fall through to UTC.
    }
  }
  return `${dateTimeFormat("UTC").format(date)} UTC`;
}
