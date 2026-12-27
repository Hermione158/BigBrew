# ADR-009: Order input validation for Senior/PWD ID number and customer first name

- **Status:** Accepted
- **Date:** 2026-12-27
- **Decision owner:** Project owner
- **Related requirements/specifications:** BR-DISC-004, BR-MENU-009; `docs/specifications/data-model.md`, `docs/specifications/menu-and-ordering.md`, `docs/specifications/payments-discounts-refunds.md`, `docs/specifications/ux-flows.md`, `docs/specifications/security.md`, `docs/specifications/test-strategy.md`
- **Supersedes / superseded by:** Amends the generic "trimmed, non-empty when present, max length (e.g. 64)" rule for `discounts.id_number` in ADR-004 (2026-12-25 amendment); adds the first-name rule on top of the 2026-12-24 "first name required" decision

## 1. Context

Slice 4 stores an optional Senior/PWD ID type and ID number on `discounts`, and Slice 3 stores a required customer first name on `orders`. The existing validation only requires trimmed, non-empty text (ID number max 64; first name max 100), so values like `asdasd`, `A`, or `123` currently pass.

On 2026-12-27 the owner confirmed the real input rules:

- A Philippine Senior Citizen or PWD ID number follows the same format: `RR-PPMM-BBB-NNNNNNN` — 2 digits, hyphen, 4 digits, hyphen, 3 digits, hyphen, 7 digits. That is **16 digits + 3 hyphens = 19 characters** (for example, synthetic test value `12-3456-789-0123456`). The ID number is still optional; a blank value remains allowed and the discount still applies.
- Customer first name must contain at least 2 letters and must not contain digits. Spaces, periods, hyphens, and apostrophes are allowed, and Unicode letters such as `ñ` are allowed. A single-letter or numeric name is invalid.

The app, database, and tests need one consistent rule so invalid values cannot enter through the UI, a direct server call, or a direct database write, and so the user sees a clear error instead of having the value silently dropped.

## 2. Decision drivers

- Real Senior/PWD IDs include three hyphens at fixed positions; the stored value should match what is printed on the ID rather than a secret reformat rule.
- Blank ID fields must keep working because the discount is allowed with or without recorded ID details.
- Invalid input must block the action and show a clear error; silently dropping or silently rewriting it hides mistakes and weakens data quality.
- First names should accept common Filipino/international forms (`Jo-Ann`, `Ma. Cristina`, `D'Angelo`, `MJ`) while rejecting digits and one-letter entries.
- Validation must be enforced on the server and backed by PostgreSQL check constraints, not only in the browser.
- No real ID numbers or customer names may appear in repo files, tests, docs, or logs.

## 3. Options considered

### Option A — Exact structured validation + DB check constraints + clear errors (selected)

- Benefits: matches the printed ID format; rejects junk consistently at the server and database; gives the cashier a clear message to fix or clear the field; preserves the optional-blank discount path.
- Drawbacks: the cashier must type the hyphens; existing invalid dev rows need review/cleanup before constraints are applied.
- Risks: a mobile numeric keypad may not expose `-`; the migration must handle existing dev data with owner approval.

### Option B — Accept digits only, or strip hyphens automatically

- Benefits: easier typing on a numeric keypad.
- Drawbacks: silently changes the ID the user entered; digits-only data no longer shows the printed grouping; stripping is a hidden behavior the owner did not approve.
- Risks: inconsistent records and confusion when comparing the stored value to the physical ID.

### Option C — Keep loose validation (trim + max length only)

- Benefits: no schema or UI change.
- Drawbacks: `asdasd`, `A`, and `123` remain valid; does not meet the owner-confirmed rules.
- Risks: unusable IDs and junk names in business records.

### First-name alternatives

- **Letters/punctuation rule selected:** Unicode letters, spaces, period, hyphen, apostrophe; at least 2 letters; no digits; max 100 characters.
- **Letters only (rejected):** would reject common names like `Jo-Ann`, `Ma. Cristina`, and `D'Angelo`.
- **Digits allowed (rejected):** owner confirmed numbers are never part of a name.

## 4. Decision

Adopt Option A for both inputs.

### Senior/PWD ID number (`discounts.id_number`)

- Optional and nullable. Trim leading/trailing whitespace; blank/whitespace-only becomes `NULL` and the discount still applies.
- When non-blank, after trim it must match exactly:

  ```text
  ^[0-9]{2}-[0-9]{4}-[0-9]{3}-[0-9]{7}$
  ```

  That is 19 characters: 2 digits, `-`, 4 digits, `-`, 3 digits, `-`, 7 digits.
- The same format applies to both `id_type = senior` and `id_type = pwd`.
- Do **not** auto-strip, auto-format, or silently drop an invalid value. Show a clear, generic validation error (never echoing the entered ID number) and keep the discount unapplied until the cashier fixes or clears the field.
- Enforce the same rule with a PostgreSQL check constraint on `discounts.id_number` (`NULL` or matching the 19-character format).
- Store the value as `text` to preserve leading zeros and hyphens.

### Customer first name (`orders.customer_first_name`)

- Required. Trim leading/trailing whitespace; reject blank/whitespace-only.
- Maximum 100 characters.
- Must contain **at least 2 letters** (so `A` is invalid; `Jo`, `MJ`, `Maria` are valid).
- Must contain **no digits**.
- Allowed characters: Unicode letters (including `ñ`), spaces, periods (`.`), hyphens (`-`), and apostrophes (`'`). Reject other symbols/characters.
- Valid examples: `Jo`, `MJ`, `Maria`, `Jo-Ann`, `Ma. Cristina`, `D'Angelo`, `Peña`.
- Invalid examples: `A`, `1`, `123`, `Juan123`, `@@`.
- Do not silently translate or drop the input. Show a clear validation error and block order confirmation until fixed.
- Enforce the same rule with a PostgreSQL check constraint on `orders.customer_first_name` (verify PostgreSQL Unicode letter matching on the dev database before applying the migration).
- Share the rule between client feedback and server validation; the server remains the authority.

### UI and data-migration behavior

- Both mobile fields show clear helper text/error messages and keep the entered value so the cashier can correct it.
- For the ID number, helper text shows the expected grouping/example; confirm the mobile input hint/keyboard still allows typing the three hyphens (a strict numeric keypad may hide `-`). Do not silently reformat.
- Before adding the new database check constraints, inspect existing development rows for invalid first names or ID numbers. If any invalid rows exist, show them to the owner and get explicit approval before cleanup; never auto-delete or auto-rewrite business records.
- Update synthetic test fixtures/E2E data to valid formats (fake IDs like `12-3456-789-0123456`; letters-only names) and add unit, integration, and E2E coverage for invalid and blank cases.

## 5. Consequences

- Positive consequences: consistent real-world ID format; cleaner customer names; invalid data blocked at multiple layers; clear cashier feedback; no silent data loss.
- Negative consequences / trade-offs: more typing (hyphens) for the cashier; stricter helper/error text needed; existing dev test rows or fixtures with values like `TEST-ID-123` or `A` must be updated or cleaned with approval.
- Follow-up work:
  - Implement validation in `src/lib/validation.ts` and client forms.
  - Generate and review a migration adding both PostgreSQL check constraints; check existing dev rows first and obtain approval before any cleanup; apply to dev only.
  - Add unit, integration, and E2E tests, including direct-DB rejection tests.
  - Confirm the mobile keyboard/input hint allows hyphens without silent formatting.

## 6. Security, privacy, and data impact

- Validation happens at the server trust boundary and in the database; client checks are only feedback.
- ID number continues to be stored only on `discounts`, excluded from audit logs, reports, CSV exports, and logs, and visible only to roles allowed to view discounts (never Barista).
- Validation errors for the ID number must not echo the entered value or include it in logs.
- First name remains the only customer identity field; no additional personal data is added.
- Migration/cleanup of any existing invalid dev rows requires explicit owner approval.

## 7. Approval

- **Approved by:** Project owner (conversation confirmation)
- **Approval date:** 2026-12-27
