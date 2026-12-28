# Menu and Ordering Specification

- **Status:** Draft — content owner-confirmed 2026-12-22; Gate 2 updates owner-confirmed 2026-12-23; Gate 4 decisions owner-approved 2026-12-24; price provenance and optional Senior/PWD ID capture confirmed 2026-12-25; Red Velvet spelling, Crush Oreo, and included-only Whipped Cream confirmed 2026-12-26; customer first-name validation rules confirmed 2026-12-27; orders history (BB-FR-010) paid-only scope and filters confirmed 2026-12-28; document review pending
- **Version:** 0.7
- **Last updated:** 2026-12-28
- **Owner/reviewer:** Project owner
- **Related requirements:** BB-FR-001, BB-FR-002, BB-FR-003, BB-FR-004, BB-FR-010, BB-FR-016, BB-FR-017
- **Related ADRs:** ADR-001, ADR-004, ADR-008, ADR-009

## 1. Purpose

Let the cashier build an order from the real BigBrew menu, calculate the correct price, and move the order through preparation and pickup — on a phone.

## 2. Scope

### In scope
- Menu catalog: 5 categories, 46 flavors, 2 sizes, 8 paid add-ons, one included add-on per category.
- Order building: category → flavor → size → sugar → Fruit Tea base → add-ons → first name → note → quantity.
- Price calculation (category + size; included add-on free; extra add-ons paid).
- Order statuses and the barista queue.
- Orders history lookup (BB-FR-010): paid orders only, Today default in Asia/Manila, date range + optional customer first-name search, newest first, `Open order` link (see §5.1).

### Out of scope
- Customer accounts or customer-facing ordering.
- Delivery, rider, or tracking features.
- Payment gateway integration (see `payments-discounts-refunds.md`).
- Promotions beyond Senior/PWD.

## 3. Actors and permissions

| Actor/role | Allowed actions | Restrictions |
|---|---|---|
| Owner | Manage menu/prices/availability; all order actions; mark Preparing/Ready as backup | None |
| Manager | Manage menu/prices/availability; create orders, mark paid, apply discount, mark Claimed, record remake | Cannot mark Preparing/Ready; cannot remove the owner |
| Cashier | Create orders, mark paid, apply Senior/PWD after ID check, mark Claimed, record remake | Cannot mark Preparing/Ready; cannot manage users or approve refunds |
| Barista | View the paid-order queue; mark Preparing and Ready; mark remake tasks Done | Cannot see prices/reports, take payment, or apply discounts |

## 4. Preconditions and trigger

- Preconditions: the user is signed in; the menu is available; the device is connected to WiFi.
- Trigger: the cashier starts a new order.

## 5. Main workflow

1. Cashier enters the customer's first name once for the order: required; after trimming outer whitespace, at least 2 letters, no digits, max 100 characters, and only Unicode letters (including `ñ`), spaces, periods, hyphens, and apostrophes are allowed (owner-confirmed 2026-12-27; ADR-009).
2. Cashier selects a category.
3. Cashier selects a flavor. For Praf, flavors are shown in two separate groups — **Cream-Based first, then Coffee-Based** (owner-confirmed 2026-12-26).
4. Cashier selects a size (Medio or Grande).
5. Cashier selects a sugar level (25/50/75/100).
6. If Fruit Tea, the cashier selects Tea-Based or Water-Based.
7. The included add-on is attached automatically and shown as free.
8. Cashier optionally adds extra paid add-ons.
9. Cashier optionally enters a note for each drink (for example, "extra ice").
10. Cashier sets the quantity (default 1).
11. Cashier adds the line to the order and repeats for more drinks.
12. Cashier confirms the order → status **Placed**; totals shown: subtotal, then discount (if any), then truncation on the order screen.
13. Customer pays; cashier marks paid → status **Paid**.
14. The order appears in the barista queue.
15. Barista (or Owner) marks **Preparing**, then **Ready**.
16. Cashier calls the first name; Owner, Manager, or Cashier marks **Claimed**.

### 5.1 Orders history lookup (BB-FR-010)

1. Owner, Manager, or Cashier opens `/orders` (Barista denied on the server).
2. Default range is **Today** in Asia/Manila (UTC+8). The user can change inclusive `From`/`To` dates (`YYYY-MM-DD`) and enter an optional customer first name, then press **Apply** (GET form; filters stay in the URL).
3. Only **paid** orders appear (unpaid `Placed` and `Cancelled` are excluded), newest first. Partially/fully refunded orders stay listed with the derived money state (for example, `Paid · Partially Refunded`, `Paid · Refunded`).
4. Each card shows customer first name, Manila date/time, status, payable (plus refunded amount when any), item summary, and an **Open order** link to the order detail.
5. Empty range shows `No paid orders found for this date range.`; malformed/impossible dates or `To` before `From` show a clear error and no results.
6. The list never loads or shows Senior/PWD ID data or payment details. No pagination in v1.

## 6. Alternate and failure workflows

- **Unavailable flavor:** the item is disabled and cannot be added to an order.
- **Missing required field:** first name, size, sugar, or Fruit Tea base — the order cannot be confirmed.
- **Invalid first name:** a single-letter name (`A`), digits (`1`, `123`, `Juan123`), or symbols other than the allowed spaces/period/hyphen/apostrophe — show a clear validation error and block confirmation; never silently change or drop the entered value.
- **Connection lost:** show a clear error; keep the current cart in memory; do not silently submit or lose it.
- **Duplicate confirmation:** prevent double submission of the same order.
- **Price changed by the owner:** existing orders keep their original prices.

## 7. Menu catalog

> Source: owner-confirmed product list and prices (2026-12-22); prices confirmed as the current baseline on 2026-12-25. HotBrew product and flavor names follow the printed board as instructed by the owner. Owner/Manager can still edit prices in the system; old orders keep snapshot prices.

### 7.1 Categories, sizes, and included add-ons

| Category | Sub-group | Flavors | Medio | Grande | Included add-on |
|---|---|---|---|---|---|
| Milk Tea | — | 12 | ₱29 | ₱39 | Pearls |
| Praf | Coffee-Based | 5 | ₱49 | ₱59 | Whipped Cream |
| Praf | Cream-Based | 7 | ₱49 | ₱59 | Whipped Cream |
| Fruit Tea | — | 8 | ₱29 | ₱39 | Crystals |
| Ice Coffee | — | 7 | ₱29 | ₱39 | Cream Puff |
| HotBrew | — | 7 | ₱29 | ₱39 | Cream Puff |

Total: **5 categories, 46 flavors, 2 sizes**.

### 7.2 Flavors

**Milk Tea (12):** Cookies & Cream, Choco Kisses, Chocolate, Caramel Macchiato, Red Velvet, Okinawa, Winter Melon, Taro, Matcha, Salted Caramel, Dark Choco, Strawberry.

**Praf — Coffee-Based (5):** Caramel Macchiato, Coffee Jelly, Mocha, Vanilla Coffee, Spanish Latte.

**Praf — Cream-Based (7):** Cookies & Cream, Cheesecake, Chocolate, Choco Hazelnut, Matcha, Strawberry, Creamy Avocado.

**Fruit Tea (8):** Lychee, Lemon, Blueberry, Green Apple, Strawberry, Kiwi, Mango, Honey Peach.

**Ice Coffee (7):** Kape Brusko, Kape Moca, Kape Vanilla, Kape Caramel, Kape Fudge, Kape Matcha, Kape Spanish Latte.

**HotBrew (7):** Hot Brusko, Hot Moca, Hot Matcha, Hot Caramel, Hot Kokoa, Hot Spanish, Hot Vietnamese.

### 7.3 Paid add-ons (8)

| Add-on | Price |
|---|---|
| Pearl | ₱10 |
| Crystal | ₱10 |
| Cream Cheese | ₱15 |
| Crush Oreo | ₱15 |
| Coffee Jelly | ₱15 |
| Brown Sugar Jelly | ₱15 |
| Cheesecake | ₱12 |
| Cream Puff | ₱12 |

The included add-on for a category is free. Any additional add-on is charged at the price above. **No free extras:** a paid extra must be active, `is_extra = true`, and priced above 0; the category's included add-on is attached automatically by the server as free (owner-confirmed 2026-12-26).

**Whipped Cream** is included-only for Praf and is never offered as a paid extra (`is_extra = false` in `add_ons`). The catalog therefore has **9 add-on rows: 8 paid extras + Whipped Cream** (ADR-008). Crush Oreo is confirmed still current (2026-12-26).

**Naming note:** some flavors and add-ons share a name (for example, Cheesecake, Coffee Jelly, Cream Puff). They are different items. A product is identified by category + flavor, not by name alone.

## 8. Business rules

| Rule ID | Rule | Source/approval | Notes |
|---|---|---|---|
| BR-MENU-001 | Price is determined by category + size, not by flavor | Owner | Approved |
| BR-MENU-002 | Each category includes one free add-on; extra add-ons are paid | Owner | Approved |
| BR-MENU-003 | Sugar levels are 25/50/75/100; ice is a free-text note per drink | Owner | Approved |
| BR-MENU-004 | Fruit Tea requires a Tea-Based or Water-Based choice | Owner | Approved |
| BR-MENU-005 | Customer first name is captured for order calling; required and asked once per order | Owner | Required confirmed 2026-12-24 |
| BR-MENU-006 | Quantity per line item, minimum 1 | Assumption | Confirm |
| BR-MENU-007 | A product is identified by category + flavor, not flavor name alone | Design | Same names exist in different categories |
| BR-MENU-008 | Owner and Manager can manage the menu, prices, and availability | Owner | Confirmed 2026-12-24 |
| BR-MENU-009 | Customer first name: required, trimmed non-empty, max 100 characters, at least 2 letters, no digits; allowed characters are Unicode letters (including `ñ`), spaces, periods, hyphens, and apostrophes. Invalid input shows a clear error, is not silently changed/dropped, blocks confirmation, and is rejected by the server and a DB check constraint | Owner | Confirmed 2026-12-27; ADR-009 |
| BR-ORD-001 | Statuses: Placed → Paid → Preparing → Ready → Claimed; Cancelled | Owner | Approved |
| BR-ORD-002 | Payment happens before preparation | Owner | Approved |
| BR-ORD-003 | Barista and Owner mark Preparing/Ready; Manager and Cashier cannot. Owner, Manager, or Cashier mark Claimed | Owner | Preparing/Ready approved 2026-12-23; Claimed confirmed 2026-12-24 |
| BR-ORD-004 | Order totals use integer centavos; discount and truncation follow `payments-discounts-refunds.md` | Owner | Approved |
| BR-ORD-005 | Orders history (`/orders`) lists paid orders only (unpaid/cancelled excluded), defaults to Today in Asia/Manila, supports inclusive date range + optional first-name search, newest first; Owner/Manager/Cashier only; never shows Senior/PWD ID data; no pagination in v1 | Owner | Confirmed 2026-12-28 |

## 9. Data requirements

- **Category:** name, display order, active.
- **Product (flavor):** category, name, active, optional sub-group (Praf coffee/cream).
- **PriceRule:** category + size → price.
- **AddOn:** name, price, active.
- **IncludedAddOn:** category → add-on (free).
- **Order:** customer first name (required), fulfillment status, created_by, created_at, subtotal, discount, exact_total, payable, rounding_adjustment. Money/refund state is derived from Payment and Refund records and does not overwrite fulfillment status.
- **OrderItem:** product, category, size, sugar, Fruit Tea base, per-drink ice/order note, quantity, unit price, line total.
- **ItemAddOn:** add-on, included (free) or paid, price.
- **Remake:** order item, quantity, reason, status (Pending/Done), recorded_by, completed_by/at; appears on the barista queue.
- **Validation:** required first name (trimmed non-empty; max 100 characters; at least 2 letters; no digits; only Unicode letters, spaces, periods, hyphens, apostrophes), size, sugar, Fruit Tea base; quantity ≥ 1; unavailable items blocked; prices copied at order time.
- **Retention:** keep all sales records in v1; no auto-delete or archive (exports and backups serve as archive).
- **Sensitive data:** first name only; no customer accounts.

## 10. Security and privacy

- Authentication required for every order action.
- Authorization checked on the server for each action.
- Barista cannot read prices, payments, or reports.
- Audit order status changes and who made them.
- No customer contact details beyond the first name.

## 11. UI states and accessibility

- Loading, empty menu, unavailable item, validation error, success, and connection-error states.
- Mobile-first: large tap targets, one-thumb operation, minimal typing.
- Clear labels for included vs paid add-ons.
- Readable text and sufficient contrast.

## 12. Integrations and dependencies

- Payment and discount rules: `payments-discounts-refunds.md`.
- Inventory: no automatic deduction; stock is recorded manually (see `inventory.md`).
- Reports: order timestamps and item categories feed `reports.md`.

## 13. Acceptance criteria

| ID | Given | When | Then | Status |
|---|---|---|---|---|
| AC-MENU-001 | Milk Tea Grande | The cashier adds it | Price is ₱39 and Pearls are included free | Draft |
| AC-MENU-002 | Milk Tea Grande with extra Pearl | The cashier adds extra Pearl | Price is ₱39 + ₱10 | Draft |
| AC-MENU-003 | A Fruit Tea order | No tea/water choice is made | The order cannot be confirmed | Draft |
| AC-MENU-004 | A sugar selection | The cashier opens the options | Only 25/50/75/100 are shown | Draft |
| AC-MENU-005 | A confirmed order | The cashier marks it paid | Status becomes Paid and it appears in the barista queue | Draft |
| AC-MENU-006 | A paid order | The barista marks Ready | The cashier can mark Claimed | Draft |
| AC-MENU-007 | An unavailable flavor | The cashier opens the menu | The flavor is disabled | Draft |
| AC-MENU-008 | Two line items | The cashier reviews the total | The total equals the sum of line items before discount | Draft |
| AC-MENU-009 | A price change by the owner | An old order is viewed | The old order keeps its original price | Draft |
| AC-MENU-010 | A barista account | It requests sales data | The server denies the request | Draft |
| AC-MENU-011 | A first name of `A`, `123`, or `Juan123` | The cashier tries to confirm the order | A clear validation error is shown; the order is not created; the value is not silently changed or dropped | Draft |
| AC-MENU-012 | First names `Jo`, `MJ`, `Jo-Ann`, `Ma. Cristina`, `D'Angelo`, or `Peña` | The order is confirmed | The order is accepted because each has at least 2 letters, no digits, and only allowed characters | Draft |
| AC-MENU-013 | Paid and unpaid/cancelled orders | Cashier opens Orders with default Today, then filters by date range and first name | Paid orders appear newest first with items/status/payable and `Open order`; unpaid and cancelled are excluded; filters and errors behave per §5.1; Barista is denied | Draft |

## 14. Test scenarios

- Happy path: 3 drinks with different categories, sizes, sugars, and add-ons.
- Boundary: quantity 1 and a large quantity; all sugar levels; both sizes; every category; valid first-name examples with spaces, hyphen, apostrophe, period, and Unicode (`ñ`), and max length 100.
- Invalid inputs: missing size, missing sugar, missing Fruit Tea base, unavailable item; single-letter first name, digits in first name, punctuation-only/blank first name, over-length first name (rejected on client/server and direct DB write).
- Permission: barista blocked from prices and reports; cashier blocked from refund approval.
- Failure: connection lost during order building; duplicate confirm.

## 15. Open questions and assumptions

| Item | Type | Owner | Resolution/status |
|---|---|---|---|
| Current price list | Question | Owner | Closed 2026-12-25 — prices on this list are the confirmed current baseline; Owner/Manager can still edit prices in the system; old orders keep snapshots |
| Quantity per line item | Assumption | Owner | Confirm |
| First name required or optional | Question | Owner | Closed 2026-12-24 — required, asked once per order |
| First name validation rules | Question | Owner | Closed 2026-12-27 — max 100 chars; at least 2 letters; no digits; allowed Unicode letters/spaces/period/hyphen/apostrophe; invalid rejected clearly, never silently dropped (ADR-009) |
| Who marks Claimed | Assumption | Owner | Closed 2026-12-24 — Owner/Manager/Cashier |
| Manager can edit menu/prices | Question | Owner | Closed 2026-12-24 — Yes, Owner and Manager |
| "Red Velvet" spelling | Question | Owner | Closed 2026-12-26 — "Red Velvet" is correct (not "Rev Velvet") |
| Crush Oreo add-on still current | Question | Owner | Closed 2026-12-26 — Yes, still current at ₱15 |

## 16. Review and approval

- Reviewed by: Pending
- Approval date: Pending
- Notes: Content was confirmed by the owner in conversation on 2026-12-22; written document review is pending.
