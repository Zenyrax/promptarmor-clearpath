ALTER TYPE "public"."review_status" ADD VALUE 'draft' BEFORE 'pending';--> statement-breakpoint
DROP INDEX "review_requests_one_open_per_asset_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "review_requests_one_undecided_per_asset_idx" ON "review_requests" USING btree ("asset_id") WHERE "review_requests"."status" not in ('approved', 'rejected');