CREATE TYPE "public"."discount_type" AS ENUM('senior_pwd');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('cash', 'gcash');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('manual_paid');--> statement-breakpoint
CREATE TYPE "public"."senior_pwd_id_type" AS ENUM('senior', 'pwd');--> statement-breakpoint
CREATE TABLE "discounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"type" "discount_type" NOT NULL,
	"rate_bps" integer NOT NULL,
	"amount_centavos" integer NOT NULL,
	"id_type" "senior_pwd_id_type",
	"id_number" text,
	"applied_by" uuid NOT NULL,
	"applied_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discounts_rate_is_20_percent" CHECK ("discounts"."rate_bps" = 2000),
	CONSTRAINT "discounts_amount_nonnegative" CHECK ("discounts"."amount_centavos" >= 0),
	CONSTRAINT "discounts_id_number_length" CHECK ("discounts"."id_number" IS NULL OR (length(btrim("discounts"."id_number")) > 0 AND length("discounts"."id_number") <= 64))
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"method" "payment_method" NOT NULL,
	"amount_centavos" integer NOT NULL,
	"status" "payment_status" DEFAULT 'manual_paid' NOT NULL,
	"marked_by" uuid NOT NULL,
	"marked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payments_amount_nonnegative" CHECK ("payments"."amount_centavos" >= 0)
);
--> statement-breakpoint
ALTER TABLE "discounts" ADD CONSTRAINT "discounts_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discounts" ADD CONSTRAINT "discounts_applied_by_users_id_fk" FOREIGN KEY ("applied_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_marked_by_users_id_fk" FOREIGN KEY ("marked_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "discounts_order_id_unique" ON "discounts" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_order_id_unique" ON "payments" USING btree ("order_id");--> statement-breakpoint
-- Lock down the Supabase Data API: RLS enabled with no policies, and no privileges for anon/authenticated.
-- App access goes through the server-only DATABASE_URL role, never the Data API.
ALTER TABLE "public"."payments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."discounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL PRIVILEGES ON TABLE "public"."payments" FROM anon, authenticated;--> statement-breakpoint
REVOKE ALL PRIVILEGES ON TABLE "public"."discounts" FROM anon, authenticated;