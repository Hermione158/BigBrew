# ADR-008: Included-only add-ons via `add_ons.is_extra`

- **Status:** Accepted
- **Date:** 2026-12-26
- **Decision owner:** Project owner
- **Related requirements/specifications:** BR-MENU-002; `docs/specifications/menu-and-ordering.md` §7; `docs/specifications/data-model.md` §6.2
- **Supersedes / superseded by:** N/A (clarifies the 2026-12-22 menu catalog and the "8 paid add-ons" baseline)

## 1. Context

The owner-confirmed menu lists 8 paid add-ons and one free included add-on per category. Praf's included add-on is **Whipped Cream**, which is not one of the 8 paid extras. The original catalog wording could be read as either "Whipped Cream is a 9th paid add-on" or "Whipped Cream is included-only". The owner resolved this on 2026-12-26: Whipped Cream is included-only for Praf and is never offered as a paid extra.

Without a separate flag, the ordering screen would offer Whipped Cream as a paid extra or the data model would have to store Praf's inclusion as something other than an `add_ons` row. The owner also confirmed "Red Velvet" spelling and that Crush Oreo remains current.

## 2. Decision drivers

- Keep one `add_ons` catalog with a single source for included and extra add-ons.
- Keep "8 paid extras" true for ordering while allowing included-only add-ons to exist as rows.
- Keep the schema simple and editable by Owner/Manager in-app.
- Keep old orders unaffected (add-ons are snapshotted on order items later).

## 3. Options considered

### Option A — `add_ons.is_extra` boolean flag (selected)
- Benefits: one table; ordering read returns only `is_extra = true` for paid extras; included-only rows still work with `included_add_ons`; simple to edit in the menu screen.
- Drawbacks: another flag to maintain; one more checkbox in the menu UI.
- Risks: an add-on with `is_extra = false` that is not included anywhere is hidden from ordering; the UI explains this.

### Option B — Separate table for included-only add-ons
- Benefits: semantically explicit.
- Drawbacks: duplicates name/price/active rules; two sources to manage and join.
- Risks: drift between tables and more code for no real gain.

### Option C — Keep Whipped Cream as a paid add-on with price ₱0
- Benefits: no schema change.
- Drawbacks: violates the owner's rule that Whipped Cream is included-only, not a paid extra; ordering UI would show a ₱0 "extra" that should not be selectable.
- Risks: wrong menu and wrong order options.

## 4. Decision

Adopt Option A: add `add_ons.is_extra boolean NOT NULL DEFAULT true` (ADR-008).

- The seed has **9 add-on rows**: 8 paid extras with `is_extra = true` and **Whipped Cream** with `price_centavos = 0`, `is_extra = false`.
- Praf's `included_add_ons` row points to Whipped Cream. Milk Tea → Pearl, Fruit Tea → Crystal, Ice Coffee/HotBrew → Cream Puff.
- The ordering read model returns paid extras only where `is_active = true AND is_extra = true`; the included add-on per category is returned separately when active.
- Owner/Manager can edit name, price, `is_extra` ("Offered as a paid extra"), and active in the menu screen; every change is audited before/after.
- Confirm **Red Velvet** spelling and **Crush Oreo** still current (₱15) on 2026-12-26.

## 5. Consequences

- Positive consequences: matches the owner's menu; no zero-peso extra shown to cashiers; single add-on table.
- Negative consequences / trade-offs: an add-on can be hidden from ordering by unticking both extra and inclusion; staff must understand the flag.
- **Follow-up work (done in Slice 3):** Slice 3 ordering includes the category's included add-on free and only `is_extra = true` add-ons as paid extras. The owner also confirmed on 2026-12-26: **no free extras** — paid extras must have a price above 0 (`menuAddOnCreateSchema`/`menuAddOnUpdateSchema` reject `is_extra = true` with price 0; the order action rejects any non-active, included-only, or zero-price extra and attaches the included add-on automatically).

## 6. Security, privacy, and data impact

- No sensitive data. Menu mutations remain restricted to Owner/Manager (`manage_menu`) and audited.
- Old orders will snapshot add-on names and prices in Slice 3; later flag/price edits will not change old orders.

## 7. Approval

- **Approved by:** Project owner (conversation confirmation)
- **Approval date:** 2026-12-26
