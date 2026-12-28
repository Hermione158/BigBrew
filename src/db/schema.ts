import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const userRole = pgEnum('user_role', ['owner', 'manager', 'cashier', 'barista']);

// RLS is enabled and anon/authenticated privileges are revoked in the migration SQL.
export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    role: userRole('role').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    mustChangePassword: boolean('must_change_password').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('users_email_unique').on(t.email),
    index('users_role_is_active_idx').on(t.role, t.isActive),
  ],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    actorId: uuid('actor_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    beforeData: jsonb('before_data').$type<Record<string, unknown> | null>(),
    afterData: jsonb('after_data').$type<Record<string, unknown> | null>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('audit_logs_entity_idx').on(t.entityType, t.entityId),
    index('audit_logs_created_at_idx').on(t.createdAt),
    index('audit_logs_actor_id_idx').on(t.actorId),
  ],
);

export const productSubgroup = pgEnum('product_subgroup', ['coffee_based', 'cream_based']);
export const drinkSize = pgEnum('drink_size', ['medio', 'grande']);

// RLS is enabled and anon/authenticated privileges are revoked in the migration SQL.
export const categories = pgTable(
  'categories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    displayOrder: integer('display_order').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('categories_name_unique').on(t.name),
    check('categories_display_order_nonnegative', sql`${t.displayOrder} >= 0`),
  ],
);

export const products = pgTable(
  'products',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    subGroup: productSubgroup('sub_group'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('products_category_name_unique').on(t.categoryId, t.name),
    index('products_category_active_idx').on(t.categoryId, t.isActive),
  ],
);

export const priceRules = pgTable(
  'price_rules',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
    size: drinkSize('size').notNull(),
    priceCentavos: integer('price_centavos').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('price_rules_category_size_unique').on(t.categoryId, t.size),
    check('price_rules_price_nonnegative', sql`${t.priceCentavos} >= 0`),
  ],
);

export const addOns = pgTable(
  'add_ons',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    priceCentavos: integer('price_centavos').notNull(),
    // Included-only add-ons (for example Whipped Cream) are never offered as paid extras.
    isExtra: boolean('is_extra').notNull().default(true),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('add_ons_name_unique').on(t.name),
    check('add_ons_price_nonnegative', sql`${t.priceCentavos} >= 0`),
  ],
);

export const includedAddOns = pgTable(
  'included_add_ons',
  {
    categoryId: uuid('category_id')
      .primaryKey()
      .references(() => categories.id, { onDelete: 'restrict' }),
    addonId: uuid('addon_id')
      .notNull()
      .references(() => addOns.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('included_add_ons_addon_idx').on(t.addonId)],
);

export const paymentMethod = pgEnum('payment_method', ['cash', 'gcash']);
export const paymentStatus = pgEnum('payment_status', ['manual_paid']);
export const discountType = pgEnum('discount_type', ['senior_pwd']);
export const seniorPwdIdType = pgEnum('senior_pwd_id_type', ['senior', 'pwd']);

export const orderStatus = pgEnum('order_status', [
  'placed',
  'paid',
  'preparing',
  'ready',
  'claimed',
  'cancelled',
]);
export const fruitTeaBase = pgEnum('fruit_tea_base', ['tea_based', 'water_based']);

// Money/refund state is derived from payments/refunds, never stored here.
export const orders = pgTable(
  'orders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    idempotencyKey: uuid('idempotency_key').notNull(),
    customerFirstName: text('customer_first_name').notNull(),
    fulfillmentStatus: orderStatus('fulfillment_status').notNull().default('placed'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    subtotalCentavos: integer('subtotal_centavos').notNull(),
    discountCentavos: integer('discount_centavos').notNull().default(0),
    exactTotalCentavos: integer('exact_total_centavos').notNull(),
    payableCentavos: integer('payable_centavos').notNull(),
    roundingAdjustmentCentavos: integer('rounding_adjustment_centavos').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('orders_idempotency_key_unique').on(t.idempotencyKey),
    index('orders_created_at_idx').on(t.createdAt),
    index('orders_status_created_at_idx').on(t.fulfillmentStatus, t.createdAt),
    index('orders_created_by_idx').on(t.createdBy),
    check(
      'orders_first_name_valid',
      sql`length(${t.customerFirstName}) <= 100
        AND ${t.customerFirstName} = btrim(${t.customerFirstName})
        AND ${t.customerFirstName} ~ '^[[:alpha:] .''-]+$'
        AND length(regexp_replace(${t.customerFirstName}, '[^[:alpha:]]', '', 'g')) >= 2`,
    ),
    check('orders_subtotal_nonnegative', sql`${t.subtotalCentavos} >= 0`),
    check(
      'orders_discount_range',
      sql`${t.discountCentavos} >= 0 AND ${t.discountCentavos} <= ${t.subtotalCentavos}`,
    ),
    check(
      'orders_exact_total_matches',
      sql`${t.exactTotalCentavos} = ${t.subtotalCentavos} - ${t.discountCentavos}`,
    ),
    check(
      'orders_payable_whole_pesos',
      sql`${t.payableCentavos} >= 0 AND ${t.payableCentavos} % 100 = 0`,
    ),
    check(
      'orders_rounding_matches',
      sql`${t.roundingAdjustmentCentavos} = ${t.exactTotalCentavos} - ${t.payableCentavos}`,
    ),
  ],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'restrict' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
    size: drinkSize('size').notNull(),
    sugarPercent: smallint('sugar_percent').notNull(),
    fruitTeaBase: fruitTeaBase('fruit_tea_base'),
    note: text('note'),
    quantity: integer('quantity').notNull(),
    basePriceCentavos: integer('base_price_centavos').notNull(),
    unitPriceCentavos: integer('unit_price_centavos').notNull(),
    lineTotalCentavos: integer('line_total_centavos').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('order_items_order_id_idx').on(t.orderId),
    index('order_items_product_id_idx').on(t.productId),
    index('order_items_category_id_idx').on(t.categoryId),
    check('order_items_sugar_allowed', sql`${t.sugarPercent} IN (25, 50, 75, 100)`),
    check('order_items_quantity_positive', sql`${t.quantity} >= 1`),
    check('order_items_base_price_nonnegative', sql`${t.basePriceCentavos} >= 0`),
    check('order_items_unit_at_least_base', sql`${t.unitPriceCentavos} >= ${t.basePriceCentavos}`),
    check(
      'order_items_line_total_matches',
      sql`${t.lineTotalCentavos} = ${t.unitPriceCentavos} * ${t.quantity}`,
    ),
  ],
);

export const itemAddOns = pgTable(
  'item_add_ons',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderItemId: uuid('order_item_id')
      .notNull()
      .references(() => orderItems.id, { onDelete: 'restrict' }),
    addonId: uuid('addon_id')
      .notNull()
      .references(() => addOns.id, { onDelete: 'restrict' }),
    isIncluded: boolean('is_included').notNull(),
    priceCentavos: integer('price_centavos').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('item_add_ons_unique').on(t.orderItemId, t.addonId, t.isIncluded),
    index('item_add_ons_order_item_id_idx').on(t.orderItemId),
    index('item_add_ons_addon_id_idx').on(t.addonId),
    check('item_add_ons_price_nonnegative', sql`${t.priceCentavos} >= 0`),
    check('item_add_ons_included_is_free', sql`NOT ${t.isIncluded} OR ${t.priceCentavos} = 0`),
  ],
);

// Payments are manual: the cashier records them after checking cash or the GCash screenshot. No gateway.
export const payments = pgTable(
  'payments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'restrict' }),
    method: paymentMethod('method').notNull(),
    amountCentavos: integer('amount_centavos').notNull(),
    status: paymentStatus('status').notNull().default('manual_paid'),
    markedBy: uuid('marked_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    markedAt: timestamp('marked_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('payments_order_id_unique').on(t.orderId),
    check('payments_amount_nonnegative', sql`${t.amountCentavos} >= 0`),
  ],
);

// Senior/PWD ID type and number are optional and stay on this table only (never in audit logs or reports).
export const discounts = pgTable(
  'discounts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'restrict' }),
    type: discountType('type').notNull(),
    rateBps: integer('rate_bps').notNull(),
    amountCentavos: integer('amount_centavos').notNull(),
    idType: seniorPwdIdType('id_type'),
    idNumber: text('id_number'),
    appliedBy: uuid('applied_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    appliedAt: timestamp('applied_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('discounts_order_id_unique').on(t.orderId),
    check('discounts_rate_is_20_percent', sql`${t.rateBps} = 2000`),
    check('discounts_amount_nonnegative', sql`${t.amountCentavos} >= 0`),
    check(
      'discounts_id_number_format',
      sql`${t.idNumber} IS NULL OR ${t.idNumber} ~ '^[0-9]{2}-[0-9]{4}-[0-9]{3}-[0-9]{7}$'`,
    ),
  ],
);

export const refundMethod = pgEnum('refund_method', ['cash']);
export const remakeStatus = pgEnum('remake_status', ['pending', 'done']);

// Refunds are cash only and require Manager/Owner approval. Fulfillment status is never changed here.
export const refunds = pgTable(
  'refunds',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    idempotencyKey: uuid('idempotency_key').notNull(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'restrict' }),
    amountCentavos: integer('amount_centavos').notNull(),
    reason: text('reason').notNull(),
    approvedBy: uuid('approved_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    method: refundMethod('method').notNull().default('cash'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('refunds_idempotency_key_unique').on(t.idempotencyKey),
    index('refunds_order_id_idx').on(t.orderId),
    index('refunds_created_at_idx').on(t.createdAt),
    check('refunds_amount_positive', sql`${t.amountCentavos} > 0`),
    check('refunds_reason_nonempty', sql`length(btrim(${t.reason})) > 0`),
  ],
);

export const refundLines = pgTable(
  'refund_lines',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    refundId: uuid('refund_id')
      .notNull()
      .references(() => refunds.id, { onDelete: 'restrict' }),
    orderItemId: uuid('order_item_id')
      .notNull()
      .references(() => orderItems.id, { onDelete: 'restrict' }),
    quantity: integer('quantity').notNull(),
    amountCentavos: integer('amount_centavos').notNull(),
  },
  (t) => [
    uniqueIndex('refund_lines_refund_item_unique').on(t.refundId, t.orderItemId),
    index('refund_lines_refund_id_idx').on(t.refundId),
    index('refund_lines_order_item_id_idx').on(t.orderItemId),
    check('refund_lines_quantity_positive', sql`${t.quantity} >= 1`),
    check('refund_lines_amount_nonnegative', sql`${t.amountCentavos} >= 0`),
  ],
);

// Remake is the default remedy: no money moves and stock is adjusted manually later.
export const remakes = pgTable(
  'remakes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    idempotencyKey: uuid('idempotency_key').notNull(),
    orderItemId: uuid('order_item_id')
      .notNull()
      .references(() => orderItems.id, { onDelete: 'restrict' }),
    quantity: integer('quantity').notNull(),
    reason: text('reason').notNull(),
    status: remakeStatus('status').notNull().default('pending'),
    recordedBy: uuid('recorded_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
    completedBy: uuid('completed_by').references(() => users.id, { onDelete: 'restrict' }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('remakes_idempotency_key_unique').on(t.idempotencyKey),
    index('remakes_status_recorded_at_idx').on(t.status, t.recordedAt),
    index('remakes_order_item_id_idx').on(t.orderItemId),
    check('remakes_quantity_positive', sql`${t.quantity} >= 1`),
    check('remakes_reason_nonempty', sql`length(btrim(${t.reason})) > 0`),
    check(
      'remakes_completion_matches_status',
      sql`(${t.status} = 'pending' AND ${t.completedBy} IS NULL AND ${t.completedAt} IS NULL)
        OR (${t.status} = 'done' AND ${t.completedBy} IS NOT NULL AND ${t.completedAt} IS NOT NULL)`,
    ),
  ],
);
