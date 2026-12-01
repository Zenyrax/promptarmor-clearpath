-- Products become rows compliance can create, instead of a fixed enum.
-- Existing data is carried over: the three enum values become products, and
-- every asset, guideline and template is pointed at its product before the
-- old column is dropped. The unused copy_rules table goes too.
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"archived_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- Only for this migration: which enum value each product replaces.
	"legacy_type" "product_type"
);
--> statement-breakpoint
INSERT INTO "products" ("name", "description", "legacy_type", "created_at") VALUES
	('Credit card', 'Credit cards, including intro APR and rewards offers.', 'credit_card', now()),
	('Personal loan', 'Unsecured fixed-rate personal loans.', 'personal_loan', now() + interval '1 millisecond'),
	('Mortgage prequalification', 'Online prequalification for home loans. Not a commitment to lend.', 'mortgage', now() + interval '2 milliseconds');
--> statement-breakpoint
ALTER TABLE "copy_rules" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "copy_rules" CASCADE;--> statement-breakpoint
DROP INDEX "guidelines_product_created_at_idx";--> statement-breakpoint
DROP INDEX "templates_product_created_at_idx";--> statement-breakpoint
ALTER TABLE "guidelines" ADD COLUMN "product_id" uuid;--> statement-breakpoint
ALTER TABLE "review_assets" ADD COLUMN "product_id" uuid;--> statement-breakpoint
ALTER TABLE "templates" ADD COLUMN "product_id" uuid;--> statement-breakpoint
UPDATE "guidelines" SET "product_id" = p."id" FROM "products" p WHERE p."legacy_type" = "guidelines"."product_type";--> statement-breakpoint
UPDATE "review_assets" SET "product_id" = p."id" FROM "products" p WHERE p."legacy_type" = "review_assets"."product_type";--> statement-breakpoint
UPDATE "templates" SET "product_id" = p."id" FROM "products" p WHERE p."legacy_type" = "templates"."product_type";--> statement-breakpoint
ALTER TABLE "guidelines" ALTER COLUMN "product_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "review_assets" ALTER COLUMN "product_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "templates" ALTER COLUMN "product_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "products_name_idx" ON "products" USING btree (lower("name"));--> statement-breakpoint
ALTER TABLE "guidelines" ADD CONSTRAINT "guidelines_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_assets" ADD CONSTRAINT "review_assets_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "templates" ADD CONSTRAINT "templates_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "guidelines_product_created_at_idx" ON "guidelines" USING btree ("product_id","created_at");--> statement-breakpoint
CREATE INDEX "templates_product_created_at_idx" ON "templates" USING btree ("product_id","created_at");--> statement-breakpoint
ALTER TABLE "guidelines" DROP COLUMN "product_type";--> statement-breakpoint
ALTER TABLE "review_assets" DROP COLUMN "product_type";--> statement-breakpoint
ALTER TABLE "templates" DROP COLUMN "product_type";--> statement-breakpoint
ALTER TABLE "products" DROP COLUMN "legacy_type";--> statement-breakpoint
DROP TYPE "public"."product_type";
