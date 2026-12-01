-- The uploaded files table gives up the name "review_assets" so that name can
-- be used for the marketing asset itself (see the next migration).
ALTER TABLE "review_assets" RENAME TO "review_files";--> statement-breakpoint
ALTER TABLE "review_files" RENAME CONSTRAINT "review_assets_review_request_id_review_requests_id_fk" TO "review_files_review_request_id_review_requests_id_fk";--> statement-breakpoint
ALTER TABLE "review_files" RENAME CONSTRAINT "review_assets_r2_key_unique" TO "review_files_r2_key_unique";--> statement-breakpoint
ALTER INDEX "review_assets_review_request_id_idx" RENAME TO "review_files_review_request_id_idx";--> statement-breakpoint
ALTER INDEX "review_assets_pkey" RENAME TO "review_files_pkey";
