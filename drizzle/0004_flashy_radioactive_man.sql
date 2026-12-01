ALTER TABLE "users" ADD COLUMN "name" text;--> statement-breakpoint
-- Existing users get the part of their email before the @ until a real name is set.
UPDATE "users" SET "name" = split_part("email", '@', 1) WHERE "name" IS NULL;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "name" SET NOT NULL;
