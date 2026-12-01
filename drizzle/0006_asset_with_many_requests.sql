CREATE TABLE "review_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"product_type" "product_type" NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "review_files" DROP CONSTRAINT "review_files_r2_key_unique";--> statement-breakpoint
ALTER TABLE "review_requests" ADD COLUMN "asset_id" uuid;--> statement-breakpoint
ALTER TABLE "review_requests" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "review_assets" ADD CONSTRAINT "review_assets_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_requests" ADD CONSTRAINT "review_requests_asset_id_review_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."review_assets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "review_files_request_key_idx" ON "review_files" USING btree ("review_request_id","r2_key");--> statement-breakpoint
CREATE UNIQUE INDEX "review_requests_asset_version_idx" ON "review_requests" USING btree ("asset_id","version");--> statement-breakpoint
CREATE UNIQUE INDEX "review_requests_one_open_per_asset_idx" ON "review_requests" USING btree ("asset_id") WHERE "review_requests"."status" in ('pending', 'in_review', 'changes_requested');--> statement-breakpoint
-- Every existing request becomes version 1 of its own asset. The asset reuses
-- the request's id, which is simply a convenient unique value.
INSERT INTO "review_assets" ("id", "title", "product_type", "created_by", "created_at")
SELECT "id", "title", "product_type", "created_by", "created_at" FROM "review_requests";--> statement-breakpoint
UPDATE "review_requests" SET "asset_id" = "id";--> statement-breakpoint
ALTER TABLE "review_requests" ALTER COLUMN "asset_id" SET NOT NULL;
