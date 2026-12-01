CREATE TYPE "public"."ai_verdict" AS ENUM('likely_to_pass', 'unlikely_to_pass');--> statement-breakpoint
CREATE TABLE "ai_checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"review_request_id" uuid,
	"verdict" "ai_verdict" NOT NULL,
	"summary" text NOT NULL,
	"issues" jsonb NOT NULL,
	"skipped_files" jsonb NOT NULL,
	"content_hash" text NOT NULL,
	"model" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_checks" ADD CONSTRAINT "ai_checks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_checks" ADD CONSTRAINT "ai_checks_review_request_id_review_requests_id_fk" FOREIGN KEY ("review_request_id") REFERENCES "public"."review_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_checks_review_request_id_idx" ON "ai_checks" USING btree ("review_request_id");