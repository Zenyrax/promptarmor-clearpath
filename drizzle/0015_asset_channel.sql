CREATE TYPE "public"."channel" AS ENUM('email', 'social', 'display', 'search', 'affiliate', 'website', 'direct_mail', 'other');--> statement-breakpoint
-- Assets created before channels existed are recorded as "other".
ALTER TABLE "review_assets" ADD COLUMN "channel" "channel" DEFAULT 'other' NOT NULL;--> statement-breakpoint
ALTER TABLE "review_assets" ALTER COLUMN "channel" DROP DEFAULT;
