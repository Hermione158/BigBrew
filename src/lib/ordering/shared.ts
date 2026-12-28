import type { ProductSubGroup } from '@/lib/menu/shared';

export const SUGAR_PERCENTS = [25, 50, 75, 100] as const;
export type SugarPercent = (typeof SUGAR_PERCENTS)[number];

export const FRUIT_TEA_BASES = ['tea_based', 'water_based'] as const;
export type FruitTeaBase = (typeof FRUIT_TEA_BASES)[number];

export const FRUIT_TEA_BASE_LABELS: Record<FruitTeaBase, string> = {
  tea_based: 'Tea-Based',
  water_based: 'Water-Based',
};

export const ORDER_STATUS_LABELS = {
  placed: 'Placed',
  paid: 'Paid',
  preparing: 'Preparing',
  ready: 'Ready',
  claimed: 'Claimed',
  cancelled: 'Cancelled',
} as const;

export type OrderStatus = keyof typeof ORDER_STATUS_LABELS;

// Only the next status is legal; skipped, backwards, and repeated transitions are rejected.
export const ORDER_STATUS_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  placed: ['paid', 'cancelled'],
  paid: ['preparing'],
  preparing: ['ready'],
  ready: ['claimed'],
  claimed: [],
  cancelled: [],
};

export function canTransitionOrderStatus(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_STATUS_TRANSITIONS[from]?.includes(to) ?? false;
}

export const ORDER_STATUS_ACTIONS = ['preparing', 'ready', 'claimed'] as const;
export type OrderStatusAction = (typeof ORDER_STATUS_ACTIONS)[number];
export const ORDER_STATUS_ACTION_FROM: Record<OrderStatusAction, OrderStatus> = {
  preparing: 'paid',
  ready: 'preparing',
  claimed: 'ready',
};
export const ORDER_STATUS_ACTION_LABELS: Record<OrderStatusAction, string> = {
  preparing: 'Start preparing',
  ready: 'Mark ready',
  claimed: 'Mark claimed',
};

export const QUEUE_STATUSES = ['paid', 'preparing', 'ready'] as const;
export type QueueStatus = (typeof QUEUE_STATUSES)[number];

export const PAYMENT_METHODS = ['cash', 'gcash'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  gcash: 'GCash',
};

export const DISCOUNT_ID_TYPES = ['senior', 'pwd'] as const;
export type DiscountIdType = (typeof DISCOUNT_ID_TYPES)[number];

export const DISCOUNT_ID_TYPE_LABELS: Record<DiscountIdType, string> = {
  senior: 'Senior',
  pwd: 'PWD',
};

// Derived from payment/refund records; never stored on orders.
export type MoneyState = 'unpaid' | 'paid' | 'partially_refunded' | 'refunded';
export const MONEY_STATE_LABELS: Record<MoneyState, string> = {
  unpaid: 'Unpaid',
  paid: 'Paid',
  partially_refunded: 'Partially Refunded',
  refunded: 'Refunded',
};

export const REMEDY_WINDOW_ERROR =
  'Refunds and remakes are only allowed on the day the order was paid (Asia/Manila).';

// Refunds are cash only in v1, even for GCash-paid orders.
export type RefundMethod = 'cash';
export const REFUND_METHOD_LABELS: Record<RefundMethod, string> = {
  cash: 'Cash',
};

export type RemakeStatus = 'pending' | 'done';
export const REMAKE_STATUS_LABELS: Record<RemakeStatus, string> = {
  pending: 'Pending',
  done: 'Done',
};

// Fruit Tea is the only category that asks for Tea-Based/Water-Based (seeded category name).
export const FRUIT_TEA_CATEGORY_NAME = 'Fruit Tea';

export const MAX_LINE_QUANTITY = 99;
export const MAX_NOTE_LENGTH = 200;
export const MAX_REASON_LENGTH = 500;
export const MAX_LINE_ITEMS = 50;
export const DISCOUNT_ID_NUMBER_LENGTH = 19;
export const DISCOUNT_ID_NUMBER_FORMAT_HINT = 'RR-PPMM-BBB-NNNNNNN';
// Database integer maximum, so unit/line/order centavos fit the integer columns.
export const MAX_CENTAVOS = 2_147_483_647;

export type OrderDetailItemAddOn = {
  addonId: string;
  name: string;
  isIncluded: boolean;
  priceCentavos: number;
};

export type OrderDetailItem = {
  id: string;
  productId: string;
  productName: string;
  categoryId: string;
  categoryName: string;
  subGroup: ProductSubGroup | null;
  size: 'medio' | 'grande';
  sugarPercent: SugarPercent;
  fruitTeaBase: FruitTeaBase | null;
  note: string | null;
  quantity: number;
  basePriceCentavos: number;
  unitPriceCentavos: number;
  lineTotalCentavos: number;
  refundedQuantity: number;
  addOns: OrderDetailItemAddOn[];
};

export type OrderDetailPayment = {
  method: PaymentMethod;
  amountCentavos: number;
  status: 'manual_paid';
  markedBy: string;
  markedByName: string;
  markedAt: Date;
};

export type OrderDetailDiscount = {
  type: 'senior_pwd';
  rateBps: 2000;
  amountCentavos: number;
  idType: DiscountIdType | null;
  idNumber: string | null;
  appliedBy: string;
  appliedByName: string;
  appliedAt: Date;
};

export type OrderDetailRefundLine = {
  orderItemId: string;
  quantity: number;
  amountCentavos: number;
};

export type OrderDetailRefund = {
  id: string;
  amountCentavos: number;
  reason: string;
  method: RefundMethod;
  approvedBy: string;
  approvedByName: string;
  createdAt: Date;
  lines: OrderDetailRefundLine[];
};

export type OrderDetailRemake = {
  id: string;
  orderItemId: string;
  quantity: number;
  reason: string;
  status: RemakeStatus;
  recordedBy: string;
  recordedByName: string;
  recordedAt: Date;
  completedBy: string | null;
  completedByName: string | null;
  completedAt: Date | null;
};

export type OrderDetail = {
  id: string;
  customerFirstName: string;
  fulfillmentStatus: OrderStatus;
  createdAt: Date;
  createdBy: string;
  subtotalCentavos: number;
  discountCentavos: number;
  exactTotalCentavos: number;
  payableCentavos: number;
  roundingAdjustmentCentavos: number;
  refundedCentavos: number;
  moneyState: MoneyState;
  discount: OrderDetailDiscount | null;
  payment: OrderDetailPayment | null;
  refunds: OrderDetailRefund[];
  remakes: OrderDetailRemake[];
  items: OrderDetailItem[];
};

// Shape the order screen sends to the createOrder server action; the server validates and reprices it.
export type OrderItemInput = {
  productId: string;
  size: 'medio' | 'grande';
  sugarPercent: SugarPercent;
  fruitTeaBase: FruitTeaBase | null;
  extraAddonIds: string[];
  note: string;
  quantity: number;
};

export type CreateOrderInput = {
  idempotencyKey: string;
  customerFirstName: string;
  items: OrderItemInput[];
};

export type ApplyDiscountInput = {
  orderId: string;
  idType?: DiscountIdType | '';
  idNumber?: string;
};

export type MarkOrderPaidInput = {
  orderId: string;
  method: PaymentMethod;
};

export type AdvanceOrderStatusInput = {
  orderId: string;
  status: OrderStatusAction;
};

export type RecordRemakeInput = {
  idempotencyKey: string;
  orderItemId: string;
  quantity: number;
  reason: string;
};

export type CompleteRemakeInput = {
  remakeId: string;
};

export type ApproveRefundInput = {
  idempotencyKey: string;
  orderId: string;
  orderItemId: string;
  quantity: number;
  reason: string;
};

// Queue projection for every role, including Barista: no prices, discounts, payments, or audit data.
export type QueueOrderAddOn = {
  addonId: string;
  name: string;
  isIncluded: boolean;
};

export type QueueOrderItem = {
  id: string;
  productName: string;
  categoryName: string;
  size: 'medio' | 'grande';
  sugarPercent: SugarPercent;
  fruitTeaBase: FruitTeaBase | null;
  note: string | null;
  quantity: number;
  refundedQuantity: number;
  addOns: QueueOrderAddOn[];
};

export type QueueOrder = {
  id: string;
  customerFirstName: string;
  fulfillmentStatus: QueueStatus;
  createdAt: Date;
  items: QueueOrderItem[];
};

// Pending remake task shown on the barista queue: no prices, discounts, or payment data.
export type QueueRemake = {
  id: string;
  orderId: string;
  customerFirstName: string;
  productName: string;
  size: 'medio' | 'grande';
  quantity: number;
  reason: string;
  recordedAt: Date;
};

// Paid orders only; never includes Senior/PWD ID data.
export type OrderHistoryItem = {
  productName: string;
  quantity: number;
};

export type OrderHistoryEntry = {
  id: string;
  customerFirstName: string;
  fulfillmentStatus: OrderStatus;
  createdAt: Date;
  payableCentavos: number;
  refundedCentavos: number;
  moneyState: MoneyState;
  items: OrderHistoryItem[];
};
