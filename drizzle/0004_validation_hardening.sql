ALTER TABLE "discounts" DROP CONSTRAINT "discounts_id_number_length";--> statement-breakpoint
ALTER TABLE "orders" DROP CONSTRAINT "orders_first_name_nonempty";--> statement-breakpoint
ALTER TABLE "discounts" ADD CONSTRAINT "discounts_id_number_format" CHECK ("discounts"."id_number" IS NULL OR "discounts"."id_number" ~ '^[0-9]{2}-[0-9]{4}-[0-9]{3}-[0-9]{7}$');--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_first_name_valid" CHECK (length("orders"."customer_first_name") <= 100
        AND "orders"."customer_first_name" = btrim("orders"."customer_first_name")
        AND "orders"."customer_first_name" ~ '^[[:alpha:] .''-]+$'
        AND length(regexp_replace("orders"."customer_first_name", '[^[:alpha:]]', '', 'g')) >= 2);