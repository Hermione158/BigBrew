import { z } from 'zod';
import { DRINK_SIZES, parsePesosToCentavos, PRODUCT_SUBGROUPS } from './menu/shared';
import {
  DISCOUNT_ID_NUMBER_FORMAT_HINT,
  DISCOUNT_ID_NUMBER_LENGTH,
  DISCOUNT_ID_TYPES,
  FRUIT_TEA_BASES,
  MAX_LINE_ITEMS,
  ORDER_STATUS_ACTIONS,
  MAX_LINE_QUANTITY,
  MAX_NOTE_LENGTH,
  MAX_REASON_LENGTH,
  PAYMENT_METHODS,
  SUGAR_PERCENTS,
} from './ordering/shared';
import { ROLES } from './permissions';

// Supabase Auth uses bcrypt, which only considers the first 72 bytes.
export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(72, 'Password must be at most 72 characters.');

export const signInSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.')),
  password: z.string().min(1, 'Enter your password.').max(72, 'Incorrect email or password.'),
});

export const setPasswordSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

const NAME_CHARACTERS = /^[\p{L}\p{M} .'-]+$/u;
const CUSTOMER_NAME_CHARACTERS = /^[\p{L} .'-]+$/u;
const hasTwoLetters = (value: string) => (value.match(/\p{L}/gu) ?? []).length >= 2;

// First names can be short (e.g. "MJ", "Ed", "Jo"), but must be real letters, not digits or symbols.
export const nameSchema = z
  .string()
  .trim()
  .min(1, 'Enter the staff name.')
  .max(100, 'Name is too long.')
  .regex(NAME_CHARACTERS, 'Name can only contain letters, spaces, periods, hyphens, and apostrophes.')
  .refine(hasTwoLetters, 'Enter a real name (at least 2 letters, no numbers).');

// ADR-009: customer first name after trimming (at least 2 letters, no digits, max 100 chars).
export const customerFirstNameSchema = z
  .string()
  .trim()
  .min(1, "Enter the customer's first name.")
  .max(100, 'First name must be 100 characters or fewer.')
  .regex(
    CUSTOMER_NAME_CHARACTERS,
    'First name can only contain letters, spaces, periods, hyphens, and apostrophes (no numbers).',
  )
  .refine(hasTwoLetters, 'First name must contain at least 2 letters.');

// ADR-009: optional; blank becomes null, otherwise exact 19-char RR-PPMM-BBB-NNNNNNN. Error never echoes the value.
export const discountIdNumberSchema = z
  .string()
  .trim()
  .refine((value) => value === '' || /^[0-9]{2}-[0-9]{4}-[0-9]{3}-[0-9]{7}$/.test(value), {
    message: `Enter the ID number in the format ${DISCOUNT_ID_NUMBER_FORMAT_HINT} (${DISCOUNT_ID_NUMBER_LENGTH} characters, including hyphens), or leave it blank.`,
  })
  .optional()
  .transform((value) => (value ? value : null));

export const createStaffSchema = z.object({
  name: nameSchema,
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.')),
  role: z.enum(ROLES),
  temporaryPassword: passwordSchema,
});

export const updateStaffSchema = z.object({
  userId: z.uuid(),
  name: nameSchema,
  role: z.enum(ROLES),
});

export const resetPasswordSchema = z.object({
  userId: z.uuid(),
  temporaryPassword: passwordSchema,
});

export const userActionSchema = z.object({ userId: z.uuid() });

const menuNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter a name.')
  .max(100, 'Name is too long.')
  .regex(
    /^[\p{L}\p{N} &'().-]+$/u,
    "Name can only contain letters, numbers, spaces, and basic punctuation (&, apostrophes, periods, hyphens, parentheses).",
  )
  .refine((value) => /\p{L}/u.test(value), 'Name must include at least one letter.');

const priceInputSchema = z
  .string()
  .trim()
  .refine((value) => parsePesosToCentavos(value) !== null, 'Enter a price in pesos, up to 2 decimals.')
  .transform((value) => parsePesosToCentavos(value)!);

const displayOrderSchema = z
  .string()
  .trim()
  .regex(/^\d{1,3}$/, 'Enter a whole display order from 0 to 999.')
  .transform(Number);

const subGroupInputSchema = z.enum(PRODUCT_SUBGROUPS).or(z.literal(''));

export const menuCategoryUpdateSchema = z.object({
  categoryId: z.uuid(),
  displayOrder: displayOrderSchema,
  isActive: z.boolean(),
});

export const menuPriceUpdateSchema = z.object({
  priceRuleId: z.uuid(),
  price: priceInputSchema,
});

export const menuProductCreateSchema = z.object({
  categoryId: z.uuid(),
  name: menuNameSchema,
  subGroup: subGroupInputSchema,
  isActive: z.boolean(),
});

export const menuProductUpdateSchema = z.object({
  productId: z.uuid(),
  name: menuNameSchema,
  subGroup: subGroupInputSchema,
  isActive: z.boolean(),
});

const paidExtraRequiresPrice = {
  message: 'Paid extras need a price above 0. Untick "Offered as a paid extra" for an included-only add-on.',
  path: ['price'],
};

export const menuAddOnCreateSchema = z
  .object({
    name: menuNameSchema,
    price: priceInputSchema,
    isExtra: z.boolean(),
    isActive: z.boolean(),
  })
  .refine((value) => !value.isExtra || value.price > 0, paidExtraRequiresPrice);

export const menuAddOnUpdateSchema = z
  .object({
    addOnId: z.uuid(),
    name: menuNameSchema,
    price: priceInputSchema,
    isExtra: z.boolean(),
    isActive: z.boolean(),
  })
  .refine((value) => !value.isExtra || value.price > 0, paidExtraRequiresPrice);

export const menuIncludedAddOnSchema = z.object({
  categoryId: z.uuid(),
  addonId: z.uuid(),
});

const sugarPercentSchema = z.union([
  z.literal(SUGAR_PERCENTS[0]),
  z.literal(SUGAR_PERCENTS[1]),
  z.literal(SUGAR_PERCENTS[2]),
  z.literal(SUGAR_PERCENTS[3]),
]);

export const orderItemInputSchema = z.object({
  productId: z.uuid(),
  size: z.enum(DRINK_SIZES),
  sugarPercent: sugarPercentSchema,
  fruitTeaBase: z
    .enum(FRUIT_TEA_BASES)
    .nullable()
    .optional()
    .transform((value) => value ?? null),
  extraAddonIds: z
    .array(z.uuid())
    .max(20)
    .refine((ids) => new Set(ids).size === ids.length, 'Each extra add-on can only be added once per drink.'),
  note: z
    .string()
    .trim()
    .max(MAX_NOTE_LENGTH, `Note must be ${MAX_NOTE_LENGTH} characters or fewer.`)
    .optional()
    .transform((value) => (value ? value : null)),
  quantity: z
    .number()
    .int('Quantity must be a whole number.')
    .min(1, 'Quantity must be at least 1.')
    .max(MAX_LINE_QUANTITY, `Quantity cannot be more than ${MAX_LINE_QUANTITY}.`),
});

export const createOrderSchema = z.object({
  idempotencyKey: z.uuid(),
  customerFirstName: customerFirstNameSchema,
  items: z
    .array(orderItemInputSchema)
    .min(1, 'Add at least one drink.')
    .max(MAX_LINE_ITEMS, `An order can have at most ${MAX_LINE_ITEMS} drinks.`),
});

export const cancelOrderSchema = z.object({
  orderId: z.uuid(),
});

// Senior/PWD ID fields are optional; blank values are stored as null. Strict so totals/amounts are never client-supplied.
export const applyDiscountSchema = z.strictObject({
  orderId: z.uuid(),
  idType: z
    .union([z.enum(DISCOUNT_ID_TYPES), z.literal('')])
    .optional()
    .transform((value) => (value ? value : null)),
  idNumber: discountIdNumberSchema,
});

export const markOrderPaidSchema = z.strictObject({
  orderId: z.uuid(),
  method: z.enum(PAYMENT_METHODS),
});

export const advanceOrderStatusSchema = z.strictObject({
  orderId: z.uuid(),
  status: z.enum(ORDER_STATUS_ACTIONS),
});

const reasonSchema = z
  .string()
  .trim()
  .min(1, 'Enter a reason.')
  .max(MAX_REASON_LENGTH, `Reason must be ${MAX_REASON_LENGTH} characters or fewer.`);

const positiveQuantitySchema = z
  .number()
  .int('Quantity must be a whole number.')
  .min(1, 'Quantity must be at least 1.');

// Strict: refund amounts are always calculated on the server, never supplied by the client.
export const recordRemakeSchema = z.strictObject({
  idempotencyKey: z.uuid(),
  orderItemId: z.uuid(),
  quantity: positiveQuantitySchema,
  reason: reasonSchema,
});

export const completeRemakeSchema = z.strictObject({
  remakeId: z.uuid(),
});

export const approveRefundSchema = z.strictObject({
  idempotencyKey: z.uuid(),
  orderId: z.uuid(),
  orderItemId: z.uuid(),
  quantity: positiveQuantitySchema,
  reason: reasonSchema,
});

export function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? 'Please check the form and try again.';
}
