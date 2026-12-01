ALTER TYPE "public"."review_status" ADD VALUE 'in_review' BEFORE 'changes_requested';--> statement-breakpoint
ALTER TABLE "review_requests" ADD COLUMN "claimed_by" uuid;--> statement-breakpoint
ALTER TABLE "review_requests" ADD COLUMN "claimed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "review_requests" ADD COLUMN "decided_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "review_requests" ADD COLUMN "decision_notes" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "review_requests" ADD CONSTRAINT "review_requests_claimed_by_users_id_fk" FOREIGN KEY ("claimed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;