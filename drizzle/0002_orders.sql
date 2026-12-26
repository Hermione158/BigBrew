CREATE TYPE "public"."fruit_tea_base" AS ENUM('tea_based', 'water_based');--> statement-breakpoint
CREATE TYPE "public"."order_status" AS ENUM('placed', 'paid', 'preparing', 'ready', 'claimed', 'cancelled');--> statement-breakpoint
CREATE TABLE "item_add_ons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_item_id" uuid NOT NULL,
	"addon_id" uuid NOT NULL,
	"is_included" boolean NOT NULL,
	"price_centavos" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "item_add_ons_price_nonnegative" CHECK ("item_add_ons"."price_centavos" >= 0),
	CONSTRAINT "item_add_ons_included_is_free" CHECK (NOT "item_add_ons"."is_included" OR "item_add_ons"."price_centavos" = 0)
);
--> statement-breakpoint
CREATE TABLE "order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"size" "drink_size" NOT NULL,
	"sugar_percent" smallint NOT NULL,
	"fruit_tea_base" "fruit_tea_base",
	"note" text,
	"quantity" integer NOT NULL,
	"base_price_centavos" integer NOT NULL,
	"unit_price_centavos" integer NOT NULL,
	"line_total_centavos" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_items_sugar_allowed" CHECK ("order_items"."sugar_percent" IN (25, 50, 75, 100)),
	CONSTRAINT "order_items_quantity_positive" CHECK ("order_items"."quantity" >= 1),
	CONSTRAINT "order_items_base_price_nonnegative" CHECK ("order_items"."base_price_centavos" >= 0),
	CONSTRAINT "order_items_unit_at_least_base" CHECK ("order_items"."unit_price_centavos" >= "order_items"."base_price_centavos"),
	CONSTRAINT "order_items_line_total_matches" CHECK ("order_items"."line_total_centavos" = "order_items"."unit_price_centavos" * "order_items"."quantity")
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"idempotency_key" uuid NOT NULL,
	"customer_first_name" text NOT NULL,
	"fulfillment_status" "order_status" DEFAULT 'placed' NOT NULL,
	"created_by" uuid NOT NULL,
	"subtotal_centavos" integer NOT NULL,
	"discount_centavos" integer DEFAULT 0 NOT NULL,
	"exact_total_centavos" integer NOT NULL,
	"payable_centavos" integer NOT NULL,
	"rounding_adjustment_centavos" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_first_name_nonempty" CHECK (length(btrim("orders"."customer_first_name")) > 0),
	CONSTRAINT "orders_subtotal_nonnegative" CHECK ("orders"."subtotal_centavos" >= 0),
	CONSTRAINT "orders_discount_range" CHECK ("orders"."discount_centavos" >= 0 AND "orders"."discount_centavos" <= "orders"."subtotal_centavos"),
	CONSTRAINT "orders_exact_total_matches" CHECK ("orders"."exact_total_centavos" = "orders"."subtotal_centavos" - "orders"."discount_centavos"),
	CONSTRAINT "orders_payable_whole_pesos" CHECK ("orders"."payable_centavos" >= 0 AND "orders"."payable_centavos" % 100 = 0),
	CONSTRAINT "orders_rounding_matches" CHECK ("orders"."rounding_adjustment_centavos" = "orders"."exact_total_centavos" - "orders"."payable_centavos")
);
--> statement-breakpoint
ALTER TABLE "item_add_ons" ADD CONSTRAINT "item_add_ons_order_item_id_order_items_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_add_ons" ADD CONSTRAINT "item_add_ons_addon_id_add_ons_id_fk" FOREIGN KEY ("addon_id") REFERENCES "public"."add_ons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "item_add_ons_unique" ON "item_add_ons" USING btree ("order_item_id","addon_id","is_included");--> statement-breakpoint
CREATE INDEX "item_add_ons_order_item_id_idx" ON "item_add_ons" USING btree ("order_item_id");--> statement-breakpoint
CREATE INDEX "item_add_ons_addon_id_idx" ON "item_add_ons" USING btree ("addon_id");--> statement-breakpoint
CREATE INDEX "order_items_order_id_idx" ON "order_items" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "order_items_product_id_idx" ON "order_items" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "order_items_category_id_idx" ON "order_items" USING btree ("category_id");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_idempotency_key_unique" ON "orders" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "orders_created_at_idx" ON "orders" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "orders_status_created_at_idx" ON "orders" USING btree ("fulfillment_status","created_at");--> statement-breakpoint
CREATE INDEX "orders_created_by_idx" ON "orders" USING btree ("created_by");--> statement-breakpoint
-- Lock down the Supabase Data API: RLS enabled with no policies, and no privileges for anon/authenticated.
-- App access goes through the server-only DATABASE_URL role, never the Data API.
ALTER TABLE "public"."orders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."order_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."item_add_ons" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL PRIVILEGES ON TABLE "public"."orders" FROM anon, authenticated;--> statement-breakpoint
REVOKE ALL PRIVILEGES ON TABLE "public"."order_items" FROM anon, authenticated;--> statement-breakpoint
REVOKE ALL PRIVILEGES ON TABLE "public"."item_add_ons" FROM anon, authenticated;