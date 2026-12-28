# Mobile-First UX Flows and Wireframes

- **Status:** Reviewed — Gate 4 owner review complete 2026-12-24; price confirmation and optional Senior/PWD ID capture 2026-12-25; Senior/PWD ID number format and customer first-name validation confirmed 2026-12-27; orders history flow (BB-FR-010) and same-day refund/remake window documented 2026-12-28
- **Version:** 0.6
- **Last updated:** 2026-12-28
- **Owner/reviewer:** Project owner
- **Related requirements:** BB-FR-001..005, 009..012, 014..019; BB-NFR-003..005, 007..010
- **Related ADRs:** ADR-006, ADR-007, ADR-009

## 1. Purpose and design principles

Define the phone-first screens and states for the staff-only app before implementation. Wireframes here are structural, not final visual design.

- **English-only UI:** all labels, messages, and helper text are in English (owner decision 2026-12-24).
- **Phone first, one thumb:** large tap targets (at least ~44px), primary action easy to reach at the bottom, minimal typing. Desktop widths stay usable.
- **Fast counter flow:** category → flavor → options → add drink should take few taps; duplicates are handled by defaults (quantity 1, included add-on shown automatically).
- **Truthful labels:** payment is **"Manually marked as paid"**, never "verified". Fulfillment status and money/refund state always appear separately (for example, `Claimed · Partially Refunded`).
- **No silent failures:** WiFi loss shows a clear error and keeps the cart in memory; nothing is silently submitted or lost. Retries reuse the same idempotency key.
- **Role-aware UI:** show actions a role can use; hide or disable with a short reason where helpful. The server still enforces every permission, so UI visibility is never the security control.
- **Server recalculation:** prices, discount, truncation, and refund amounts shown in the UI come from server calculations; the client preview is only a preview.
- **No offline mode:** show a connection banner and retry state; do not cache business data for offline use.

## 2. App shell and navigation

- **Top bar:** screen title, signed-in staff name and role, connection status, Sign out (always reachable).
- **Bottom navigation by role (examples, final labels at implementation):**
  - **Cashier:** New Order · Orders / Queue · (no reports, no stock)
  - **Barista:** Queue (with Pending remake tasks) only; no prices, payments, discounts, reports, or stock controls
  - **Manager:** Orders · Queue (view) · Stock · Reports · Menu (refund approvals where allowed)
  - **Owner:** Orders · Queue · Stock · Reports · Menu · Users
- **Permission denied screen:** clear message that the role cannot open that screen, with a back action. No dead buttons.
- **Sensitive action confirmation:** bottom sheet/dialog with a plain summary and Clear Cancel / Confirm buttons (mark paid, apply discount, approve refund, physical count, role change).

## 3. Shared states (every screen)

| State | Expected behavior |
|---|---|
| Loading | Skeleton or short progress label; primary buttons disabled while submitting |
| Empty | Plain explanation + the next useful action (for example, "No paid orders yet") |
| Validation error | Inline message beside the field; focus moves to the first invalid field |
| Permission denied | Server rejection shown as a clear "not allowed" message, never a fake success |
| Connection lost | Banner or inline error: "No connection. Not saved yet." Keep current input; allow retry with the same idempotency key. Operational fallback during WiFi downtime is manual paper order-taking |
| Duplicate submit | Button disabled while pending; server returns the existing record for a repeated idempotency key |
| Session expired | Ask the user to sign in again; preserve unsaved cart in memory where practical |
| Success | Brief confirmation containing the key facts (order status, payable, refund total, stock after) |

## 4. Flow A — Staff sign-in

1. Staff opens the app → email + password form.
2. Submit → loading → success → role-appropriate home (Cashier/Manager/Owner: Orders or New Order; Barista: Queue).
3. Wrong email/password → generic error, no hint whether the email exists.
4. Disabled account → sign-in denied with a short message.
5. No public sign-up link, no customer login, no social login.

Wireframe:

```text
+----------------------------------+
| BigBrew POS                      |
|                                  |
|  Email                           |
|  [___________________________]   |
|  Password                        |
|  [___________________________]   |
|                                  |
|  [ Sign in                    ]  |
|                                  |
|  Staff account only.             |
|  Ask the owner for an account.   |
+----------------------------------+
```

Resolved (see `security.md`): minimum 8-character password (no forced rotation); Owner sets a temporary password and the staff member must change it on first sign-in; 8-hour idle timeout + sign out at shift end.

## 5. Flow B — Cashier takes an order

**Roles:** Owner, Manager, Cashier. **Trigger:** "New Order".

1. **Customer first name** (required): asked **once** for the order at the start of the order (or at the top of the order review); never repeated per drink. After trimming outer whitespace it must be at least 2 letters, contain no digits, be at most 100 characters, and use only Unicode letters (including `ñ`), spaces, periods, hyphens, and apostrophes (owner-confirmed 2026-12-27; ADR-009). Show brief helper text and an inline error for invalid input (for example `A`, `123`, `Juan123`); block Confirm, keep the entered value, and never silently change/drop it.
2. **Category grid** (5 large buttons) → pick category (inactive hidden).
3. **Flavor list** for that category (search optional later); unavailable/inactive flavor disabled and not selectable. For Praf, flavors are separated into two labeled groups — **Cream-Based first, then Coffee-Based** (owner-confirmed 2026-12-26).
4. **Drink options** screen:
   - Size: Medio / Grande (required; shows price from server).
   - Sugar: 25% / 50% / 75% / 100% (required, large segmented buttons).
   - Fruit Tea only: Base — Tea-Based / Water-Based (required; block Add drink until chosen).
   - Included add-on shown as a free chip (for example, "Pearls — FREE included").
   - Extra paid add-ons: toggle chips with price; selected add-ons show the charged amount.
   - Per-drink note/ice: optional text field with examples ("extra ice", "less ice"); placeholder only, not a fixed list.
   - Quantity: − / count / + stepper, default 1, minimum 1.
   - Live line preview: base price + paid add-ons per drink, then line total.
   - **Add drink** (primary).
5. **Order review/cart:** customer first name at the top; list of line items with category/flavor, size, sugar, base if any, included/paid add-ons, note, quantity, line total; Subtotal only (discount breakdown appears on the Placed order screen); Edit/remove line; "Add another drink"; "Confirm order".
6. **Confirm order** → server checks menu availability and current prices, saves order as **Placed** with idempotency key, returns totals; UI shows the order screen with primary actions **Apply discount** and **Mark Paid**.
7. If an item became unavailable or changed before confirm, server rejects or returns updated info; show a clear message and let the cashier fix the line. Never silently use a different price.
8. Connection lost → keep cart in memory, show error; retry submits the same idempotency key so a duplicate order is not created.
9. Duplicate tap on Confirm → disabled while pending; server returns the same order for the same idempotency key.

Wireframe — drink options:

```text
+----------------------------------+
| <- Milk Tea            Cart (2)  |
|                                  |
| Size                             |
| [ Medio  ₱29 ] [ Grande  ₱39 ]   |
|                                  |
| Sugar                            |
| [25%] [50%] [75%] [100%]         |
|                                  |
| Included: [ Pearls  FREE ]       |
| Extra add-ons                    |
| [ Pearl +₱10 ] [ Crystal +₱10 ]  |
| [ Cream Cheese +₱15 ] ...        |
|                                  |
| Ice / note  [extra ice_____]     |
| Quantity    [ - ]  1  [ + ]      |
|                                  |
| Per drink ₱49   Line ₱49          |
| [        Add drink           ]   |
+----------------------------------+
```

Wireframe — order review:

```text
+----------------------------------+
| <- New Order                     |
| Customer: Mia                    |
|                                  |
| 1x Milk Tea Grande               |
|    75% · Pearls (free)           |
|    Ice: less ice                 |
|    ₱39                     [Edit]|
| 1x Fruit Tea Medio               |
|    50% · Water-based             |
|    Extra Pearl +₱10              |
|    ₱39                     [Edit]|
|                                  |
| Subtotal                  ₱78.00 |
|                                  |
| [   Confirm order             ]  |
+----------------------------------+
```

Notes: price and total examples above follow the owner-confirmed price list (confirmed baseline 2026-12-25); the server is the source of truth. First name is required and asked once per order; validation follows `menu-and-ordering.md` BR-MENU-009 and ADR-009 (2026-12-27). Whipped Cream is included-only for Praf (never a paid extra); confirmed 2026-12-26 in `menu-and-ordering.md` and ADR-008.

## 6. Flow C — Discount and manual payment

**Roles:** Owner, Manager, Cashier. **Trigger:** open a **Placed** order.

1. Order shows exact total, discount, truncation, and payable separately.
2. **Apply Senior/PWD discount** (only when no discount exists):
   - Confirmation sheet: "Check the physical Senior/PWD ID first. 20% off the whole order." Optional fields: ID type (Senior/PWD) and ID number — both can be left blank; the discount applies either way. If an ID number is entered, show helper text with the expected format `RR-PPMM-BBB-NNNNNNN` (19 characters: 2-4-3-7 digits separated by hyphens; same for Senior and PWD). Invalid input shows a clear inline error (without echoing the ID number), blocks applying the discount, and keeps the value so it can be fixed or cleared; it is never silently stripped, reformatted, or dropped. No ID image is captured, and the ID number is not shown in reports or exports.
   - Confirm → server validates the input and saves the optional ID type/number on the discount only (never in audit logs), recalculates discount, exact total, truncation, payable and audits the actor. An invalid ID number is rejected on the server as well as in the form; a blank ID number still allows the discount.
   - After applying: show `Senior/PWD −20%` and who applied it; button changes to disabled "Discount applied". No stacking. The order screen shows the recorded ID type/number only to roles allowed to view discounts (never Barista).
3. **Mark paid**:
   - Choose payment method: **Cash** or **GCash** (two large buttons).
   - GCash helper reminder: "Check the GCash screenshot and amount. The system does not verify GCash."
   - Confirmation sheet shows method and payable (for example, "Mark as paid: GCash ₱56.00 — manually checked by you").
   - Confirm → server transaction inserts payment, changes `placed → paid`, audits; button disabled while pending.
4. Success screen/banner: `Paid · manually marked by [staff name]` and "Order sent to barista queue". Never say "Payment verified".
5. Failure: connection lost → no success shown; keep order screen; retry is safe (unique order payment / idempotency).
6. If the order was already paid (other device/retry), server returns conflict/current state; UI refreshes to show the existing payment instead of creating a second.

Wireframe — payment state:

```text
+----------------------------------+
| Order #...        Placed · Unpaid|
|                                  |
| Subtotal                  ₱71.00 |
| Senior/PWD 20%           -₱14.20 |
| Exact total               ₱56.80 |
| Truncation                 -₱0.80|
| Payable                   ₱56.00 |
|                                  |
| [ Apply Senior/PWD discount ]    |
|                                  |
| Mark paid as                     |
| [   Cash ₱56.00   ]              |
| [   GCash ₱56.00  ]              |
|                                  |
| GCash: check screenshot manually |
| before confirming.               |
+----------------------------------+
```

## 7. Flow D — Barista queue, Preparing/Ready, and remake tasks

**Roles:** Barista and Owner can update; Manager and Cashier may view the queue without those actions (per matrix).

1. Queue shows **Paid** orders first (new work), then **Preparing**, then **Ready**; each card shows first name, item count, drinks with options/notes, and time. No prices, discounts, or payment method details for Barista.
2. Partially refunded order: card marks refunded drinks clearly; remaining unrefunded drinks still move through preparation.
3. Fully refunded order: removed from the queue and cannot be marked Claimed (**server-enforced**).
4. Order actions:
   - Paid → button **Start Preparing** → status `Preparing`.
   - Preparing → button **Mark Ready** → status `Ready`; order moves to Ready section for cashier pickup.
   - Buttons show loading/disabled during submit; conflicts (another device updated first) show a refresh message.
5. **Pending remake tasks** appear in a separate top section (also when the original order is already Claimed):
   - Card shows drink, quantity, reason, original order first name, time.
   - Button **Mark remake done** for Barista/Owner → confirmation → status `Done`; removes from pending.
6. Empty state: "No pending orders." Refresh button / pull-to-refresh later.

Wireframe — barista queue:

```text
+----------------------------------+
| Barista Queue          [Refresh] |
| Pending remakes (1)              |
| +------------------------------+ |
| | Remake: Milk Tea Grande x1  | |
| | Wrong flavor · Mia · 2:14 PM | |
| | [ Mark remake done ]         | |
| +------------------------------+ |
|                                  |
| PAID (2)                         |
| +------------------------------+ |
| | Mia · 2 drinks · 2:15 PM     | |
| | 1x Milk Tea Grande 75%       | |
| |   Pearls free · less ice     | |
| | 1x Fruit Tea Medio 50%       | |
| |   Water-based · extra Pearl  | |
| | [ Start preparing ]          | |
| +------------------------------+ |
|                                  |
| PREPARING (1) ...                |
| READY (1) ...                    |
+----------------------------------+
```

## 8. Flow E — Refund and remake from an order

**Trigger:** open an order paid **today** in Asia/Manila (including Claimed) and choose **Refund / remake**. After the payment day, the controls are replaced with: `Refunds and remakes are only allowed on the day the order was paid (Asia/Manila).`

1. Select the affected drink/unit:
   - Even when a line has quantity > 1, choose a refunded/remake quantity from 1 up to the remaining unrefunded/ordered units; never above the ordered quantity.
   - Show already refunded units on the line.
2. Choose remedy:
   - **Remake (default, recommended first):** no money moves. Enter quantity (default 1, per-task cap from 1 up to the ordered quantity; no cumulative cap) and required reason → confirm. Creates a Pending remake task on the barista queue. Roles: Owner/Manager/Cashier. Server enforces quantity/permission.
   - **Cash refund (exceptional):** visible to Manager/Owner for approval; Cashier cannot approve. Select quantity and required reason; method is always **Cash** (even for GCash payments). Show server-calculated amount preview and remaining payable/refundable. Partial refund = truncated discounted price per drink; the refund that completes a full refund equals the original payable, with any remainder on the last refund line (for example, 3 drinks × ₱31 with Senior/PWD → payable ₱74.00, last line absorbs the remainder above the ₱24.00/drink truncation).
3. Confirmation sheet repeats item, quantity, amount (for refund), reason, and approver. Confirm → server transaction with idempotency key; duplicate submit is safe.
4. Order detail shows settled state, for example `Claimed · Partially Refunded`; refunded drinks are marked and excluded from remaining quantity. Fulfillment status does not change. Fully refunded orders are excluded from the queue and cannot be marked Claimed.
5. Rejections (server): refund total above payable, quantity above ordered, no payment, payment day already ended in Asia/Manila, or Cashier attempting refund approval → clear error, no partial write. Remake per-task quantity above the ordered quantity is rejected. A remake recorded before midnight can still be marked Done by the Barista after midnight.

Wireframe — remedy sheet:

```text
+----------------------------------+
| Refund / remake — Milk Tea Grande|
| Ordered 2 · already refunded 0   |
| Units [ - ] 1 [ + ]              |
|                                  |
| ( Recommended ) Remake           |
|   No money moves. Goes to         |
|   barista queue as Pending.       |
|                                  |
| ( Exceptional ) Cash refund       |
|   Requires Manager/Owner.         |
|   Method: Cash only.              |
|                                  |
| Reason [______________________]  |
| Refund amount (preview)   ₱31.00 |
| [ Cancel ]        [ Continue ]   |
+----------------------------------+
```

## 9. Flow F — Ingredient inventory and stock log

**Roles:** Owner can add/edit ingredients and set thresholds; Manager records movements and sets thresholds; Cashier/Barista have no stock controls (optional read-only availability view only if needed).

1. **Stock list:** cards/rows for each ingredient with name, current quantity + unit, low-stock/out-of-stock badge. Low stock when quantity ≤ threshold; out when quantity = 0. Active/inactive filter.
2. **Ingredient form (Owner):** name, unit (`pack` / `bottle` / `piece`, one unit per ingredient), low-stock threshold, active flag. No cost field.
3. **Record movement** sheet: choose ingredient → type:
   - **Stock In:** quantity (>0), optional supplier/reference note → stock increases.
   - **Usage/Out:** quantity (>0), required free-text reason → stock decreases; **blocked** if it would go negative ("Insufficient stock" message with the current quantity).
   - **Adjustment:** positive or negative quantity, required free-text reason; blocked if the result would go below zero.
   - **Physical Count:** enter counted quantity, required free-text reason; confirmation sheet plainly shows before → counted quantity before overwriting. Records the difference as the movement. No fixed count schedule; Owner/Manager may record a count anytime.
4. After save: show new quantity, movement type, user, and timestamp. On connection loss: do not save partial; allow retry with same idempotency key.
5. **Stock log:** newest first, paginated; each row shows type, signed quantity, before → after, reason, user, timestamp. Filters by ingredient/type/date (keep simple first).

Wireframe — movement sheet:

```text
+----------------------------------+
| Record stock movement            |
| Ingredient [ Brown Sugar     v ] |
| Type       [ Stock In        v ] |
| Quantity   [ - ] 5 [ + ] pack    |
| Reason/note [ delivery ref ... ] |
|                                  |
| Stock: 3 -> 8                    |
| [ Cancel ]        [ Save ]       |
+----------------------------------+
```

## 10. Flow G — Reports and export

**Roles:** Owner and Manager only; Cashier/Barista are denied on server and UI.

1. Reports home with filter chips: **Today · This week · This month · Custom date · All time** (Asia/Manila dates). Invalid custom range (end before start) shows inline error.
2. Report sections/cards:
   - Sales summary: Gross Sales, Discounts, Truncation, Refunds, Net Sales, Transactions, Items Sold, Average Sale. Net Sales = Gross Sales − Discounts − Truncation − Refunds; the formula shown must match this definition.
   - Top 5 best-selling items in the selected period filter (by quantity; revenue secondary).
   - Peak customer times by hour/day/month.
   - Top-selling by category.
   - Low-stock and out-of-stock ingredients.
   - Stock log.
3. Empty period: friendly empty state, not an error. Loading: skeleton/spinner; buttons disabled to avoid double export.
4. **Export CSV** and **Print / PDF** (browser print) actions: values must match the screen; failure shows error and no partial file. Warning text: exported files contain sales data — store safely, do not commit to Git. No profit report or profit number.

Wireframe — mobile report card:

```text
+----------------------------------+
| Reports             [Export CSV] |
| [Today] [Week] [Month] [Custom]  |
|                                  |
| SALES SUMMARY                    |
| Gross Sales             ₱12,450  |
| Discounts                 -₱620  |
| Truncation                 -₱18  |
| Refunds                   -₱250  |
| Net Sales               ₱11,562  |
| Transactions                 148 |
| Items Sold                   201 |
| Average Sale             ₱78.12  |
|                                  |
| TOP 5 ITEMS        (see list) ... |
| PEAK TIMES         (see chart) .. |
| LOW / OUT OF STOCK (see list) ... |
+----------------------------------+
```

## 11. Flow H — Staff accounts (Owner only)

1. User list: name, email, role, active/inactive.
2. Create staff account: name, email, role, temporary password; server creates the Supabase Auth account + `users` profile with `must_change_password = true`; no public signup. On first sign-in, the staff member must set their own password (minimum 8 characters) before using the app. Resets use the same Owner-set temporary password flow.
3. Change role or deactivate/reactivate: confirmation; server enforces Owner-only, prevents removing the last active Owner; deactivation also revokes sessions; all audited.
4. No delete-account action in v1; deactivate instead.

## 12. Flow I — Orders history lookup (BB-FR-010)

**Roles:** Owner, Manager, Cashier (Barista denied).

1. Open **Orders** from the nav or Home. Default `From`/`To` = Today in Asia/Manila (UTC+8).
2. Change `From`/`To` (inclusive) and/or enter optional `Customer first name`; press **Apply** (GET form, filters stay in the URL). Invalid/impossible dates or `To` before `From` show a clear error and no results.
3. Cards newest first: customer first name, Manila date/time, combined status (`Paid`, `Paid · Partially Refunded`, `Claimed · Refunded`), `Payable ₱…` (plus `Refunded ₱…` when refunded), item summary, and **Open order** link. No Senior/PWD ID or payment details; unpaid and cancelled orders never appear.
4. Empty state: `No paid orders found for this date range.`
5. No pagination in v1.

## 13. Accessibility, responsive behavior, and resolved UX items

- Use semantic headings, labeled inputs, native buttons, visible focus, and clear error text linked to fields.
- Contrast meets readable levels; do not use color alone for Low/Out/Paid/Refunded badges (include text/icon).
- Tap targets at least ~44px; stepper and segmented buttons usable one-handed; bottom sheets trap focus and close with Cancel/back.
- Respect reduced motion; keep animations minimal; avoid layout shifts during submit.
- Verify phone widths (for example 360px) and desktop; convert tables to cards on narrow screens; print layout fits a page.
- No UI component library or icon dependency added unless approved; plain Tailwind components first.
- **Resolved UX items (2026-12-24):** UI language = English only; first name required and asked once per order; Manager can edit menu/prices; Claimed marked by Owner/Manager/Cashier; remake recorded by Cashier/Manager/Owner; stock reasons = free text; negative stock blocked with clear error; Net Sales = Gross − Discounts − Truncation − Refunds; Top 5 = top 5 in the selected period; refund preview follows the per-drink truncation + last-line remainder rule; account creation/reset = Owner temporary password + forced change.
- **Resolved UX items (2026-12-25):** menu prices/data follow the owner-confirmed list (server is source of truth); discount confirmation offers optional ID type (Senior/PWD) and ID number fields that never block the discount and are excluded from audit logs, reports, CSV, and logs.
- **Resolved UX items (2026-12-27):** customer first name validates after trim (at least 2 letters, no digits, max 100, allowed Unicode letters/spaces/period/hyphen/apostrophe) with a clear inline error and no silent change; optional ID number validates to the exact 19-character `RR-PPMM-BBB-NNNNNNN` format for both Senior and PWD with a clear error and no silent strip/drop; blank ID number still allows the discount. Implementation follow-up: confirm the mobile ID input hint/keyboard allows typing hyphens (a strict numeric keypad may not expose `-`).
- **Resolved UX items (2026-12-28):** orders history (`/orders`) defaults to Today in Asia/Manila, supports inclusive date range + optional first-name search, lists paid orders only (unpaid/cancelled excluded) newest first with `Open order`, shows clear invalid/inverted-date errors, and has no pagination in v1. Refunds and remakes can only be recorded on the same Asia/Manila day as the payment; after that the order screen shows the closed-window message instead of the Refund / remake controls.
- **Remaining open UX items:** none.
- No visual or accessibility QA has been run yet; browser verification starts with implementation.

