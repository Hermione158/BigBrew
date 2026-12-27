# Data Model — ERD and Data Dictionary

- **Status:** Reviewed — Gate 4 owner review complete 2026-12-24; optional Senior/PWD ID capture approved 2026-12-25; Senior/PWD ID number format and first-name validation rules confirmed 2026-12-27; schema/migrations updated incrementally through Slice 4 and ADR-009 validation hardening (migration `0004`)
- **Version:** 0.4
- **Last updated:** 2026-12-27
- **Owner/reviewer:** Project owner
- **Related requirements:** BB-FR-001..005, 007, 009..012, 014..019; BB-NFR-001, 002, 008..010
- **Related ADRs:** ADR-002, ADR-003, ADR-004, ADR-006, ADR-007, ADR-009

## 1. Purpose

Define the PostgreSQL entities, relationships, snapshots, and invariants before writing migrations. The schema enforces money correctness, per-drink refunds, manual payments, manual stock movements, and an honest audit trail. Open business rules stay marked **Open** and must not be silently decided in code.

## 2. Conventions

- **Database:** Supabase Free PostgreSQL; schema accessed through Drizzle ORM from Next.js server code only.
- **Primary keys:** UUID (`gen_random_uuid()`), except join/PK tables noted below.
- **Money:** integer **centavos** only; never floating point. Order and line amounts are non-negative integers. Report sums may use `bigint`.
- **Stock quantities:** whole units (integer) only in v1; no fractional stock quantities.
- **Time:** `timestamptz` stored in UTC; reports and display use `Asia/Manila` (BR-REP-003).
- **Snapshots:** an order copies the prices and category/product references it needs at sale time; later menu edits never change old orders.
- **Deletion and retention:** business records are never hard-deleted. Master records use `is_active`; foreign keys use `RESTRICT` so a referenced record cannot disappear. All records are kept indefinitely in v1 (no auto-delete or archive; exports and backups serve as archive).
- **Audit:** sensitive writes (payment marking, discount, refund, stock movement, menu/price change, user/role change) write an `audit_logs` row in the same transaction.
- **Idempotency:** client-generated UUID idempotency keys prevent duplicate record creation from double taps or retries on order confirmation, refunds, remakes, and stock movements. Payment and discount are protected by `UNIQUE(order_id)` and status-transition checks. Duplicate keys return the existing result instead of creating another record.
- **Enums:** fixed sets use PostgreSQL enums (or `CHECK`-constrained text); values below are the v1 sets.
- **Supabase Data API lockdown:** the app reads/writes through Drizzle only. Every app table in `public` must have RLS enabled with no permissive policies and all privileges revoked from `anon` and `authenticated`, so the auto-generated Supabase Data API cannot expose business data. The server connects with a server-only role; verify grants in migration tests.
- **No secrets in data:** no card numbers, CVVs, passwords, API keys, or payment secrets. Senior/PWD ID type and number are stored only on `discounts` (optional, personal data) and never in `audit_logs`, reports, CSV exports, or logs. When present, `id_number` must match the fixed 19-character format in §4.3.

## 3. ERD

```mermaid
erDiagram
    USERS ||--o{ ORDERS : creates
    USERS ||--o{ AUDIT_LOGS : performs
    USERS ||--o{ STOCK_MOVEMENTS : records
    USERS ||--o{ REFUNDS : approves
    USERS ||--o{ REMAKE : records_or_completes
    CATEGORIES ||--o{ PRODUCTS : contains
    CATEGORIES ||--o{ PRICE_RULES : priced_by
    CATEGORIES ||--o| INCLUDED_ADD_ONS : includes
    ADD_ONS ||--o{ INCLUDED_ADD_ONS : included_as
    PRODUCTS ||--o{ ORDER_ITEMS : ordered_as
    CATEGORIES ||--o{ ORDER_ITEMS : categorized_as
    ORDERS ||--|{ ORDER_ITEMS : contains
    ORDER_ITEMS ||--o{ ITEM_ADD_ONS : has
    ADD_ONS ||--o{ ITEM_ADD_ONS : selected_as
    ORDERS ||--o| PAYMENTS : paid_by
    ORDERS ||--o| DISCOUNTS : discounted_by
    ORDERS ||--o{ REFUNDS : refunded_by
    REFUNDS ||--|{ REFUND_LINES : contains
    ORDER_ITEMS ||--o{ REFUND_LINES : refunded_in
    ORDER_ITEMS ||--o{ REMAKE : remade_as
    INGREDIENTS ||--o{ STOCK_MOVEMENTS : moved_by
```

## 4. Cross-entity invariants

### 4.1 Order and money

- `orders.exact_total_centavos = subtotal_centavos - discount_centavos`
- `orders.rounding_adjustment_centavos = exact_total_centavos - payable_centavos`
- `orders.payable_centavos` is a multiple of 100 centavos and is never negative.
- `orders.payable_centavos = floor(exact_total_centavos / 100) * 100`
- `subtotal_centavos` equals the sum of `order_items.line_total_centavos`.
- `orders.customer_first_name`: required; trimmed non-empty; max 100 characters; at least 2 letters; no digits; only Unicode letters, spaces, periods, hyphens, and apostrophes (owner-confirmed 2026-12-27; ADR-009). Invalid values are rejected by server validation and a DB check constraint, never silently dropped.
- **Money/refund state is derived, never stored on `orders`:**
  - `Unpaid`: no `payments` row exists.
  - `Paid`: a payment exists and no refunds exist.
  - `Partially Refunded`: a payment exists and `0 < sum(refunds.amount_centavos) < orders.payable_centavos`.
  - `Refunded`: a payment exists and `sum(refunds.amount_centavos) = orders.payable_centavos`.

### 4.2 Fulfillment state

- `orders.fulfillment_status`: `placed → paid → preparing → ready → claimed`; `placed → cancelled`.
- Payment marking sets `placed → paid` and inserts the payment in one transaction.
- Only Barista and Owner may change to `preparing` or `ready`; only the role matrix in `roles-permissions.md` may mark `claimed`.
- Refunds never change `fulfillment_status`. A fully refunded order leaves the barista queue and cannot be marked `claimed` (application rule from `PLAN.md`).

### 4.3 Payment and discount

- At most one `payments` row per order (`UNIQUE(order_id)`), amount must equal `orders.payable_centavos`, status is `manual_paid` only. Never label it verified.
- At most one `discounts` row per order (`UNIQUE(order_id)`); type `senior_pwd`, rate `2000` basis points (20%), amount = 20% of `orders.subtotal_centavos`. Optional `id_type` (`senior`/`pwd`) and `id_number` may be stored on the discount row when provided; the discount applies even when both are omitted. `id_number` is blank → `NULL`, or exactly 19 characters in the format `RR-PPMM-BBB-NNNNNNN` (2 digits, `-`, 4 digits, `-`, 3 digits, `-`, 7 digits = 16 digits + 3 hyphens) for both Senior and PWD; no auto-strip or silent drop; enforced by server validation and a DB check constraint (owner-confirmed 2026-12-27; ADR-009). They are never copied to `audit_logs`, reports, CSV exports, or logs.
- Payment, discount, and order-status writes are atomic and idempotent against duplicate submits.

### 4.4 Refunds and remakes

- Refund is cash only (`method = cash`), approved by a Manager or Owner, and requires a reason. It can only be recorded for an order that has a payment.
- Refund lines reference an `order_item`; `quantity >= 1`; cumulative refunded quantity per item never exceeds the ordered quantity.
- Cumulative refunds for the order never exceed `orders.payable_centavos`.
- **Refund amount rule (owner-approved 2026-12-24):**
  - A partial refund (not all ordered units refunded after this refund) = the affected drink's discounted unit price, truncated to whole pesos, per unit.
  - The refund that completes a full refund (all ordered units refunded) makes the order's total refunds equal `orders.payable_centavos`: its amount = `payable_centavos − total already refunded`. Each line uses the truncated per-drink amount; any remainder goes on the last `refund_lines.amount_centavos` row of that refund (same transaction).
  - Example: 3 drinks × ₱31.00 with Senior/PWD → payable ₱74.00; per-drink truncated refund is ₱24.00 each. Refunding two drinks gives ₱48.00; the final drink's refund is ₱26.00 so the total is ₱74.00.
  - Worst-case remainder can exceed ₱1 for multi-drink orders (up to roughly one peso per drink before the last).
- Remake is a task per `order_item` with `quantity`, `reason`, and `status` (`pending` → `done`); no money moves. Stock effect is a manual movement. Quantity cap is per task: `1..order_items.quantity`; no cumulative remake cap.

### 4.5 Stock and audit

- Every stock movement and the matching `ingredients.current_quantity` update happen in one transaction.
- `stock_movements.quantity_after = quantity_before + quantity_delta`; `ingredients.current_quantity` must equal the latest `quantity_after`.
- `quantity_after >= 0` and `ingredients.current_quantity >= 0`; negative stock is blocked (owner-approved 2026-12-24).
- Audit rows are append-only and never contain passwords, tokens, secrets, or ID numbers.

## 5. Physical table names

`users`, `audit_logs`, `categories`, `products`, `price_rules`, `add_ons`, `included_add_ons`, `orders`, `order_items`, `item_add_ons`, `payments`, `discounts`, `refunds`, `refund_lines`, `remakes`, `ingredients`, `stock_movements` (17 tables; no `settings` table in v1).

## 6. Data dictionary

### 6.1 Access and audit

#### `users`

Staff profile linked to Supabase Auth. Password hashes live only in Supabase Auth; there is no password column here.

| Column | Type | Rules / notes |
|---|---|---|
| `id` | `uuid` | PK; equals the Supabase Auth user id |
| `name` | `text` | Required display name |
| `email` | `text` | Required, unique; staff sign-in email |
| `role` | `user_role` | Required: `owner`, `manager`, `cashier`, `barista` |
| `is_active` | `boolean` | Default `true`; inactive users are denied on every request |
| `must_change_password` | `boolean` | Default `true`; set when the Owner creates the account with a temporary password or resets it; cleared after the staff member sets their own password |
| `created_at` | `timestamptz` | Default `now()` |
| `updated_at` | `timestamptz` | Updated on change |

- A Supabase Auth user without an active `users` row has no access.
- Only the Owner can create or change staff accounts; no public signup. The Owner creates the account with a temporary password via the server-only admin API; the staff member must change it on first sign-in (`must_change_password = true`).
- Role changes and deactivation are audited and take effect on the next request.

#### `audit_logs`

| Column | Type | Rules / notes |
|---|---|---|
| `id` | `uuid` | PK |
| `actor_id` | `uuid` | Required FK → `users.id`, `RESTRICT` |
| `action` | `text` | Required; e.g. `payment.marked_paid`, `refund.approved`, `stock.adjusted`, `menu.price_changed`, `user.role_changed` |
| `entity_type` | `text` | Required; table/entity name |
| `entity_id` | `text` | Required; affected record id |
| `before_data` | `jsonb` | Nullable snapshot before change |
| `after_data` | `jsonb` | Nullable snapshot after change |
| `created_at` | `timestamptz` | Default `now()`; immutable |

Indexes: `(entity_type, entity_id)`, `(created_at)`, `(actor_id)`. Append-only; written in the same transaction as the sensitive action; never store passwords, tokens, secrets, or Senior/PWD ID numbers.

### 6.2 Menu

#### `categories`

| Column | Type | Rules / notes |
|---|---|---|
| `id` | `uuid` | PK |
| `name` | `text` | Required, unique (Milk Tea, Praf, Fruit Tea, Ice Coffee, HotBrew) |
| `display_order` | `integer` | Required; menu ordering |
| `is_active` | `boolean` | Default `true`; inactive category hidden from new orders |
| `created_at` / `updated_at` | `timestamptz` | Default `now()` |

#### `products` (flavors)

| Column | Type | Rules / notes |
|---|---|---|
| `id` | `uuid` | PK |
| `category_id` | `uuid` | Required FK → `categories.id`, `RESTRICT` |
| `name` | `text` | Required; flavor name |
| `sub_group` | `product_subgroup` | Nullable: `coffee_based`, `cream_based` (Praf only) |
| `is_active` | `boolean` | Default `true`; inactive flavor cannot be added to new orders |
| `created_at` / `updated_at` | `timestamptz` | Default `now()` |

- `UNIQUE(category_id, name)`. A product is identified by category + flavor, because names like Cheesecake and Coffee Jelly appear in different groups/categories.
- Index: `(category_id, is_active)`.

#### `price_rules`

| Column | Type | Rules / notes |
|---|---|---|
| `id` | `uuid` | PK |
| `category_id` | `uuid` | Required FK → `categories.id`, `RESTRICT` |
| `size` | `drink_size` | Required: `medio`, `grande` |
| `price_centavos` | `integer` | Required, `CHECK (price_centavos >= 0)` |
| `created_at` / `updated_at` | `timestamptz` | Default `now()` |

- `UNIQUE(category_id, size)` — one current price per category + size.
- Orders snapshot the price; changing a price never changes old orders. Price changes are audited.

#### `add_ons`

| Column | Type | Rules / notes |
|---|---|---|
| `id` | `uuid` | PK |
| `name` | `text` | Required, unique; add-on names are separate from flavor names |
| `price_centavos` | `integer` | Required, `CHECK (price_centavos >= 0)` |
| `is_extra` | `boolean` | Default `true`; `true` = offered as a paid extra, `false` = included-only (for example Whipped Cream for Praf) |
| `is_active` | `boolean` | Default `true`; inactive add-on hidden from new orders |
| `created_at` / `updated_at` | `timestamptz` | Default `now()` |

#### `included_add_ons`

| Column | Type | Rules / notes |
|---|---|---|
| `category_id` | `uuid` | PK, FK → `categories.id`, `RESTRICT` |
| `addon_id` | `uuid` | Required FK → `add_ons.id`, `RESTRICT` |
| `created_at` | `timestamptz` | Default `now()` |

- The PK enforces **one included add-on per category** (BR-MENU-002). Included add-ons are free; extra add-ons are paid. Only add-ons with `is_extra = true` appear as paid extra choices; an included-only add-on (`is_extra = false`, e.g. Whipped Cream for Praf) appears only as a category's included add-on (ADR-008).
- The order snapshots each selected add-on in `item_add_ons`; later changes do not affect old orders.

### 6.3 Orders and line items

#### `orders`

| Column | Type | Rules / notes |
|---|---|---|
| `id` | `uuid` | PK |
| `idempotency_key` | `uuid` | Required, unique; client-generated per confirmation; duplicate submit returns the existing order |
| `customer_first_name` | `text` | Required (`NOT NULL`); trimmed non-empty; max 100 characters; at least 2 letters; no digits; only Unicode letters, spaces, periods, hyphens, and apostrophes; first name for order calling. Validated on the server and enforced by a DB check constraint (owner-confirmed 2026-12-27, ADR-009) |
| `fulfillment_status` | `order_status` | Required, default `placed`: `placed`, `paid`, `preparing`, `ready`, `claimed`, `cancelled` |
| `created_by` | `uuid` | Required FK → `users.id`, `RESTRICT` |
| `subtotal_centavos` | `integer` | Required, `CHECK (subtotal_centavos >= 0)` |
| `discount_centavos` | `integer` | Required, default `0`, `CHECK (discount_centavos >= 0 AND discount_centavos <= subtotal_centavos)` |
| `exact_total_centavos` | `integer` | Required; `CHECK (exact_total_centavos = subtotal_centavos - discount_centavos)` |
| `payable_centavos` | `integer` | Required; `CHECK (payable_centavos >= 0 AND payable_centavos % 100 = 0)` |
| `rounding_adjustment_centavos` | `integer` | Required; `CHECK (rounding_adjustment_centavos = exact_total_centavos - payable_centavos)` |
| `created_at` | `timestamptz` | Default `now()`; report filter uses this (Asia/Manila) |
| `updated_at` | `timestamptz` | Updated on change |

- Money/refund state is derived from `payments` and `refunds`; it is never stored on this row and never overwrites `fulfillment_status`.
- Order + line items + add-ons are created together in one transaction when the cashier confirms.
- Indexes: `(created_at)`, `(fulfillment_status, created_at)`, `(created_by)`.
- No delete path. Cancellation is only from `placed` before payment.

#### `order_items`

| Column | Type | Rules / notes |
|---|---|---|
| `id` | `uuid` | PK |
| `order_id` | `uuid` | Required FK → `orders.id`, `RESTRICT` |
| `product_id` | `uuid` | Required FK → `products.id`, `RESTRICT` |
| `category_id` | `uuid` | Required FK → `categories.id`, `RESTRICT`; category snapshot for historical reports |
| `size` | `drink_size` | Required: `medio`, `grande` |
| `sugar_percent` | `smallint` | Required; `CHECK (sugar_percent IN (25, 50, 75, 100))` |
| `fruit_tea_base` | `fruit_tea_base` | Nullable: `tea_based`, `water_based`; required when category is Fruit Tea (app validation) |
| `note` | `text` | Nullable; per-drink ice/order note (free text) |
| `quantity` | `integer` | Required, `CHECK (quantity >= 1)` |
| `base_price_centavos` | `integer` | Required snapshot of category + size price; `CHECK (base_price_centavos >= 0)` |
| `unit_price_centavos` | `integer` | Required; base price + paid add-ons for one drink; `CHECK (unit_price_centavos >= base_price_centavos)` |
| `line_total_centavos` | `integer` | Required; `CHECK (line_total_centavos = unit_price_centavos * quantity)` |
| `created_at` | `timestamptz` | Default `now()` |

Indexes: `(order_id)`, `(product_id)`, `(category_id)`. Old orders keep their snapshot prices.

#### `item_add_ons`

| Column | Type | Rules / notes |
|---|---|---|
| `id` | `uuid` | PK |
| `order_item_id` | `uuid` | Required FK → `order_items.id`, `RESTRICT` |
| `addon_id` | `uuid` | Required FK → `add_ons.id`, `RESTRICT` |
| `is_included` | `boolean` | Required; `true` = category-included free add-on |
| `price_centavos` | `integer` | Required; `CHECK (price_centavos >= 0)` and `CHECK (NOT is_included OR price_centavos = 0)` |
| `created_at` | `timestamptz` | Default `now()` |

- `UNIQUE(order_item_id, addon_id, is_included)` — one free included row and at most one paid extra row per add-on on an item. The same add-on can be both included free and added again as a paid extra.
- `unit_price_centavos` on `order_items` = `base_price_centavos` + sum of paid `item_add_ons.price_centavos`; enforced in the order transaction.
- Index: `(order_item_id)`, `(addon_id)`.

### 6.4 Payments, discounts, refunds, and remakes

#### `payments`

| Column | Type | Rules / notes |
|---|---|---|
| `id` | `uuid` | PK |
| `order_id` | `uuid` | Required, unique FK → `orders.id`, `RESTRICT` |
| `method` | `payment_method` | Required: `cash`, `gcash` |
| `amount_centavos` | `integer` | Required, `CHECK (amount_centavos >= 0)`; must equal `orders.payable_centavos` |
| `status` | `payment_status` | Required, default `manual_paid`; the only v1 value |
| `marked_by` | `uuid` | Required FK → `users.id`, `RESTRICT` |
| `marked_at` | `timestamptz` | Required, default `now()` |

- One payment per order (`UNIQUE(order_id)`). Marking paid inserts this row, changes the order `placed → paid`, and writes an audit row in one transaction.
- The UI and reports must say **"manually marked as paid"**, never "verified". There is no gateway, reference, or server verification in v1.
- No update or delete path for payments in v1.

#### `discounts`

| Column | Type | Rules / notes |
|---|---|---|
| `id` | `uuid` | PK |
| `order_id` | `uuid` | Required, unique FK → `orders.id`, `RESTRICT` |
| `type` | `discount_type` | Required: `senior_pwd` |
| `rate_bps` | `integer` | Required; `CHECK (rate_bps = 2000)` = 20% |
| `amount_centavos` | `integer` | Required, `CHECK (amount_centavos >= 0)`; must equal 20% of `orders.subtotal_centavos` |
| `applied_by` | `uuid` | Required FK → `users.id`, `RESTRICT` |
| `applied_at` | `timestamptz` | Required, default `now()` |
| `id_type` | `senior_pwd_id_type` | Nullable: `senior`, `pwd`; optional ID record-keeping when the ID is shown |
| `id_number` | `text` | Nullable; optional Senior/PWD ID number; after trimming outer whitespace, either `NULL`/blank or exactly 19 characters matching `^[0-9]{2}-[0-9]{4}-[0-9]{3}-[0-9]{7}$` (2-4-3-7 digits separated by hyphens) for both Senior and PWD; no auto-strip/silent drop; enforced by server validation and a DB check constraint (owner-confirmed 2026-12-27, ADR-009); never copied to audit, reports, CSV, or logs |

- One discount per order (`UNIQUE(order_id)`); no stacking. Applied by Cashier/Manager/Owner after the ID check; Barista denied.
- Senior/PWD ID type and number are optional (owner-approved 2026-12-25): the discount is applied with or without them; no ID image is captured. When an ID number is entered, it must match the exact 19-character `RR-PPMM-BBB-NNNNNNN` format for both Senior and PWD; an invalid value shows a clear error and blocks applying the discount until fixed or cleared (never silently dropped or auto-stripped) (owner-confirmed 2026-12-27, ADR-009). They are stored only on `discounts`, displayed only to roles allowed to view discounts (never to Barista), and excluded from `audit_logs`, reports, CSV exports, application logs, and error messages.
- Discount + order totals + audit are written in one transaction.

#### `refunds`

| Column | Type | Rules / notes |
|---|---|---|
| `id` | `uuid` | PK |
| `idempotency_key` | `uuid` | Required, unique; prevents duplicate refund creation on retry |
| `order_id` | `uuid` | Required FK → `orders.id`, `RESTRICT` |
| `amount_centavos` | `integer` | Required, `CHECK (amount_centavos > 0)`; equals sum of its `refund_lines` |
| `reason` | `text` | Required |
| `approved_by` | `uuid` | Required FK → `users.id`, `RESTRICT`; must be Manager or Owner (server check) |
| `method` | `refund_method` | Required, default `cash`; only `cash` in v1 (even for GCash payments) |
| `created_at` | `timestamptz` | Default `now()` |

- Index: `(order_id)`, `(created_at)`.
- Requires an existing payment. Refunds never change `fulfillment_status`; a fully refunded order remains in its fulfillment state (for example `claimed`) but is excluded from the barista queue and cannot be marked `claimed`.
- Total of all refunds for the order must stay `<= orders.payable_centavos`; a full refund must equal `orders.payable_centavos`.

#### `refund_lines`

| Column | Type | Rules / notes |
|---|---|---|
| `id` | `uuid` | PK |
| `refund_id` | `uuid` | Required FK → `refunds.id`, `RESTRICT` |
| `order_item_id` | `uuid` | Required FK → `order_items.id`, `RESTRICT` |
| `quantity` | `integer` | Required, `CHECK (quantity >= 1)` |
| `amount_centavos` | `integer` | Required, `CHECK (amount_centavos >= 0)` |

- `UNIQUE(refund_id, order_item_id)`; indexes on `refund_id`, `order_item_id`.
- Refunds are per drink (unit), even when the line quantity is greater than 1. Cumulative `refund_lines.quantity` per `order_item` must not exceed `order_items.quantity`.
- Amount rule (owner-approved 2026-12-24): partial refund line = discounted unit price of the drink, truncated, × quantity. The refund that completes a full refund sets the order total to `orders.payable_centavos`; any remainder above the truncated line amounts goes on the last `refund_lines.amount_centavos` of that refund. Refund + lines are written in one transaction after locking the order and items.

#### `remakes`

| Column | Type | Rules / notes |
|---|---|---|
| `id` | `uuid` | PK |
| `idempotency_key` | `uuid` | Required, unique; prevents duplicate remake creation on retry |
| `order_item_id` | `uuid` | Required FK → `order_items.id`, `RESTRICT` |
| `quantity` | `integer` | Required, `CHECK (quantity >= 1)`; per-task cap `1..order_items.quantity` (app validation); no cumulative cap across remakes |
| `reason` | `text` | Required |
| `status` | `remake_status` | Required, default `pending`: `pending`, `done` |
| `recorded_by` | `uuid` | Required FK → `users.id`, `RESTRICT` (Cashier/Manager/Owner confirmed) |
| `recorded_at` | `timestamptz` | Required, default `now()` |
| `completed_by` | `uuid` | Nullable FK → `users.id`, `RESTRICT`; Barista or Owner only (server check) |
| `completed_at` | `timestamptz` | Nullable |

- `CHECK ((status = 'pending' AND completed_by IS NULL AND completed_at IS NULL) OR (status = 'done' AND completed_by IS NOT NULL AND completed_at IS NOT NULL))`.
- No money moves for a remake. Stock effect is recorded manually as a `stock_movements` row, not auto-deducted.
- Pending remakes appear in the barista queue even when the original order is already `claimed`; `pending → done` is one-way.
- Index: `(status, recorded_at)`, `(order_item_id)`.

### 6.5 Inventory

#### `ingredients`

| Column | Type | Rules / notes |
|---|---|---|
| `id` | `uuid` | PK |
| `name` | `text` | Required, unique; owner-managed and confidential |
| `unit` | `ingredient_unit` | Required: `pack`, `bottle`, `piece`; one unit per ingredient, no conversion |
| `current_quantity` | `integer` | Required, default `0`, `CHECK (current_quantity >= 0)`; negative stock blocked (owner-approved 2026-12-24) |
| `low_stock_threshold` | `integer` | Required, default `0`, `CHECK (low_stock_threshold >= 0)` |
| `is_active` | `boolean` | Default `true` |
| `created_at` / `updated_at` | `timestamptz` | Default `now()` |

- Low stock is derived: `current_quantity <= low_stock_threshold`; out of stock is `current_quantity = 0`.
- No cost column in v1 (BR-INV-006). Ingredient names/quantities are business-confidential and never stored in the repository or documentation; demo and test data must be fake.
- Index: `(is_active)`.

#### `stock_movements`

| Column | Type | Rules / notes |
|---|---|---|
| `id` | `uuid` | PK |
| `idempotency_key` | `uuid` | Required, unique; prevents double-recording the same movement on retry |
| `ingredient_id` | `uuid` | Required FK → `ingredients.id`, `RESTRICT` |
| `type` | `stock_movement_type` | Required: `stock_in`, `usage_out`, `adjustment`, `physical_count` |
| `quantity_delta` | `integer` | Required; signed change applied to stock |
| `quantity_before` | `integer` | Required, `CHECK (quantity_before >= 0)` |
| `quantity_after` | `integer` | Required, `CHECK (quantity_after >= 0 AND quantity_after = quantity_before + quantity_delta)` |
| `reason` | `text` | Required for usage/out, adjustment, and physical count; optional for stock in (supplier/reference note). Free text in v1 (no enum). |
| `created_by` | `uuid` | Required FK → `users.id`, `RESTRICT` |
| `created_at` | `timestamptz` | Default `now()`; immutable |

- Type checks: `stock_in` has `quantity_delta > 0`; `usage_out` has `quantity_delta < 0`; `adjustment` has `quantity_delta <> 0`; `physical_count` records the counted stock, so `quantity_after` is the counted quantity and `quantity_delta` may be zero when the count matches current stock.
- Reason check: `CHECK (type = 'stock_in' OR (reason IS NOT NULL AND length(btrim(reason)) > 0))`.
- Movement insert, `ingredients.current_quantity` update, and audit row happen in one transaction with the ingredient row locked. Validate the request against the locked current stock so concurrent movements cannot overwrite each other.
- Indexes: `(ingredient_id, created_at)`, `(created_at)`, `(type)`. Append-only; no update or delete path.
- Negative stock is blocked: insufficient stock is rejected with a clear error. Physical Count is allowed anytime; no fixed count schedule is enforced.

## 7. Physical indexes summary

| Table | Indexes |
|---|---|
| `users` | unique `(email)`, `(role, is_active)` |
| `audit_logs` | `(entity_type, entity_id)`, `(created_at)`, `(actor_id)` |
| `products` | `(category_id, is_active)`, unique `(category_id, name)` |
| `price_rules` | unique `(category_id, size)` |
| `included_add_ons` | `(addon_id)` |
| `orders` | `(created_at)`, `(fulfillment_status, created_at)`, `(created_by)`, unique `(idempotency_key)` |
| `order_items` | `(order_id)`, `(product_id)`, `(category_id)` |
| `item_add_ons` | `(order_item_id)`, `(addon_id)`, unique `(order_item_id, addon_id, is_included)` |
| `payments` | unique `(order_id)` |
| `discounts` | unique `(order_id)` |
| `refunds` | `(order_id)`, `(created_at)`, unique `(idempotency_key)` |
| `refund_lines` | `(refund_id)`, `(order_item_id)`, unique `(refund_id, order_item_id)` |
| `remakes` | `(status, recorded_at)`, `(order_item_id)`, unique `(idempotency_key)` |
| `stock_movements` | `(ingredient_id, created_at)`, `(created_at)`, `(type)`, unique `(idempotency_key)` |

Only these access paths are known from the current requirements; revisit indexes with real query patterns and explain plans after implementation.

## 8. Schema decisions (closed 2026-12-24)

| Item | Decision |
|---|---|
| Negative stock policy | **Block** — `ingredients.current_quantity >= 0` and `stock_movements.quantity_after >= 0` |
| Fractional stock quantities | **Whole integer units only** (pack, bottle, piece); no fractional quantities |
| Stock reason list and count frequency | **Free-text reason** required for usage/out, adjustment, and physical count; optional for stock in. **No fixed count schedule**; Owner/Manager may record Physical Count anytime |
| Senior/PWD ID record-keeping | **Optional capture (owner-approved 2026-12-25); exact format confirmed 2026-12-27 (ADR-009)** — nullable `id_type` (`senior`/`pwd`) + `id_number` on `discounts` only; blank allowed; when present must be exactly 19 characters `RR-PPMM-BBB-NNNNNNN` (2-4-3-7 digits with hyphens) for both Senior and PWD; invalid rejected clearly with no auto-strip/silent drop; DB check constraint; never in audit logs, reports, CSV, or logs |
| Partial-refund rounding and full-refund line allocation | Truncated discounted unit price per drink; refund that completes a full refund tops up to `orders.payable_centavos`; remainder on the last refund line |
| First name required vs optional | **Required** — `orders.customer_first_name` NOT NULL; trimmed non-empty; max 100 characters; at least 2 letters; no digits; only Unicode letters, spaces, periods, hyphens, apostrophes; server validation + DB check constraint (owner-confirmed 2026-12-27, ADR-009) |
| Remake quantity cap | Per-task `1..order_items.quantity`; no cumulative cap |
| Who can record a remake; who marks Claimed; Manager menu edit | Remake recorder: **Cashier/Manager/Owner**; remake Done: **Barista/Owner**; Claimed: **Owner/Manager/Cashier**; Manager can **edit menu/prices** (server permission checks, not schema shape) |
| Sales/stock retention duration | **Keep all records** in v1; no auto-delete or archive |
| `settings` table | **Dropped** in v1 (no concrete setting required yet) |

