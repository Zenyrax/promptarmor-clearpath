CREATE TYPE "public"."product_type" AS ENUM('credit_card', 'personal_loan', 'mortgage');--> statement-breakpoint
ALTER TABLE "review_requests" ADD COLUMN "product_type" "product_type" NOT NULL;