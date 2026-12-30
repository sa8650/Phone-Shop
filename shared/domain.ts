/** Domain rules shared by the API and the browser. The API is always the authority. */

// ------------------------------------------------------------------ categories

export const MAIN_CATEGORIES = [
  { slug: "smartphones", name: "Smartphones", blurb: "New and certified pre-owned phones", path: "/smartphones" },
  { slug: "laptops", name: "Laptops", blurb: "Work, study and gaming machines", path: "/laptops" },
  { slug: "gadgets", name: "Gadgets", blurb: "Watches, tablets, audio and more", path: "/gadgets" },
  { slug: "phone-accessories", name: "Phone Accessories", blurb: "Power, protection and audio", path: "/phone-accessories" },
  { slug: "laptop-accessories", name: "Laptop Accessories", blurb: "Keyboards, hubs, stands and storage", path: "/laptop-accessories" },
] as const;
export type MainCategorySlug = (typeof MAIN_CATEGORIES)[number]["slug"];
export const CATEGORY_PATHS: Record<string, string> = Object.fromEntries(MAIN_CATEGORIES.map((c) => [c.slug, c.path]));

/** Devices carry a battery health figure and a condition grade; accessories usually do not. */
export const DEVICE_CATEGORIES: readonly string[] = ["smartphones", "laptops"];
export const BATTERY_CATEGORIES: readonly string[] = ["smartphones", "laptops", "gadgets"];

// -------------------------------------------------------------------- products

export type Condition = "new" | "used";
export const CONDITIONS: Condition[] = ["new", "used"];
export const CONDITION_LABEL: Record<Condition, string> = { new: "New", used: "Used" };
export const CONDITION_LONG: Record<Condition, string> = {
  new: "Brand new, sealed",
  used: "Certified pre-owned",
};

/** Grades describe the outside of a used device. New items have none. */
export const CONDITION_GRADES = {
  "a-plus": "A+ · Like new",
  a: "A · Excellent",
  b: "B · Good",
  c: "C · Fair",
} as const;
export type ConditionGrade = keyof typeof CONDITION_GRADES;

export type ProductStatus = "draft" | "published" | "archived";
export const PRODUCT_STATUS_LABEL: Record<ProductStatus, string> = {
  draft: "Draft",
  published: "Published",
  archived: "Archived",
};

export type SpecFieldType = "text" | "number" | "select" | "boolean";
export interface SpecField {
  key: string;
  label: string;
  type: SpecFieldType;
  unit?: string;
  options?: string[];
  group?: string;
  /** Listed as a filter in the shop sidebar. */
  filterable?: boolean;
  /** Used devices only. */
  usedOnly?: boolean;
  required?: boolean;
  help?: string;
}

// ---------------------------------------------------------------------- orders

export type OrderStatus =
  | "pending" | "awaiting_payment" | "payment_verification" | "confirmed" | "processing"
  | "ready_to_ship" | "shipped" | "out_for_delivery" | "delivered" | "completed"
  | "cancelled" | "return_requested" | "returned" | "refunded";

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "Pending",
  awaiting_payment: "Awaiting payment",
  payment_verification: "Payment verification",
  confirmed: "Confirmed",
  processing: "Processing",
  ready_to_ship: "Ready to ship",
  shipped: "Shipped",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  completed: "Completed",
  cancelled: "Cancelled",
  return_requested: "Return requested",
  returned: "Returned",
  refunded: "Refunded",
};

/** Statuses a person may move an order to. Cancellations, returns and refunds have their own rules. */
export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ["awaiting_payment", "payment_verification", "confirmed", "cancelled"],
  awaiting_payment: ["payment_verification", "confirmed", "cancelled"],
  payment_verification: ["awaiting_payment", "confirmed", "cancelled"],
  confirmed: ["processing", "cancelled"],
  processing: ["ready_to_ship", "cancelled"],
  ready_to_ship: ["shipped", "cancelled"],
  shipped: ["out_for_delivery", "delivered"],
  out_for_delivery: ["delivered"],
  delivered: ["completed", "return_requested", "refunded"],
  completed: ["return_requested", "refunded"],
  cancelled: [],
  return_requested: ["returned", "delivered"],
  returned: ["refunded"],
  refunded: [],
};

/** Orders in these states still hold their stock. Moving past `ready_to_ship` frees nothing: the parcel is gone. */
export const STOCK_HOLDING: OrderStatus[] = ["pending", "awaiting_payment", "payment_verification", "confirmed", "processing", "ready_to_ship", "shipped", "out_for_delivery", "delivered", "completed", "return_requested"];
export const RELEASES_STOCK: OrderStatus[] = ["cancelled", "returned", "refunded"];
export const PRE_DISPATCH: OrderStatus[] = ["pending", "awaiting_payment", "payment_verification", "confirmed", "processing", "ready_to_ship"];
/** The journey shown on the tracking page. Exception states are shown separately, never invented. */
export const TRACK_STEPS: OrderStatus[] = ["pending", "confirmed", "processing", "ready_to_ship", "shipped", "out_for_delivery", "delivered", "completed"];

export const CANCELLABLE_BY_CUSTOMER: OrderStatus[] = ["pending", "awaiting_payment", "payment_verification", "confirmed"];
export const RETURN_WINDOW_START: OrderStatus[] = ["delivered", "completed"];
export const CAN_REVIEW: OrderStatus[] = ["delivered", "completed"];

export const CUSTOMER_CANCEL_REASONS: Record<string, string> = {
  changed_mind: "I changed my mind",
  ordered_by_mistake: "I ordered by mistake",
  found_elsewhere: "I found it somewhere else",
  delivery_too_slow: "Delivery is taking too long",
  wrong_details: "I entered the wrong details",
};
export const STAFF_CANCEL_REASONS: Record<string, string> = {
  out_of_stock: "Out of stock",
  pricing_error: "Pricing error",
  cannot_fulfil: "Unable to prepare the order",
  customer_unreachable: "Customer could not be reached",
  payment_not_received: "Payment was not received",
  delivery_unavailable: "Courier does not serve the address",
  suspected_fraud: "Order appears fraudulent",
  customer_request: "Customer asked us to cancel",
};

// -------------------------------------------------------------------- payments

export type PaymentMethod = "cod" | "bkash" | "nagad" | "rocket" | "bank";
export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  cod: "Cash on delivery",
  bkash: "bKash",
  nagad: "Nagad",
  rocket: "Rocket",
  bank: "Bank transfer",
};
/** Manual methods are configured in the database, so any shop-defined code can reach the order tables. */
export type PaymentCode = string;
export const paymentMethodLabel = (code: string): string => PAYMENT_METHOD_LABEL[code as PaymentMethod] ?? code.replace(/[-_]/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

export type PaymentStatus = "unpaid" | "awaiting_verification" | "partially_paid" | "paid" | "cod_due" | "refunded" | "failed";
export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  unpaid: "Unpaid",
  awaiting_verification: "Awaiting verification",
  partially_paid: "Partially paid",
  paid: "Paid",
  cod_due: "Cash due on delivery",
  refunded: "Refunded",
  failed: "Failed",
};

/** A row in the `payments` table. Advance money is confirmed by a person, never by the website alone. */
export type PaymentRecordStatus = "awaiting_verification" | "verified" | "rejected" | "collected" | "refunded";
export const PAYMENT_RECORD_LABEL: Record<PaymentRecordStatus, string> = {
  awaiting_verification: "Awaiting verification",
  verified: "Verified",
  rejected: "Rejected",
  collected: "Collected on delivery",
  refunded: "Refunded",
};
/** How much of the order the buyer pays before delivery. */
export type AdvanceMode = "none" | "full" | "delivery_charge" | "partial" | "custom";

// -------------------------------------------------------------------- delivery

export type DeliveryMethod = "courier" | "pickup";
export const DELIVERY_METHOD_LABEL: Record<DeliveryMethod, string> = { courier: "Courier delivery", pickup: "Store pickup" };

export const DELIVERY_STATUSES = ["pending", "ready", "shipped", "out_for_delivery", "delivered", "failed", "returned"] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];
export const DELIVERY_STATUS_LABEL: Record<DeliveryStatus, string> = {
  pending: "Not dispatched",
  ready: "Ready for courier",
  shipped: "Handed to courier",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  failed: "Delivery failed",
  returned: "Returned to shop",
};

// --------------------------------------------------------------------- returns

export type ReturnStatus = "requested" | "approved" | "rejected" | "received" | "refunded" | "withdrawn";
export const RETURN_STATUS_LABEL: Record<ReturnStatus, string> = {
  requested: "Requested",
  approved: "Approved · send the item back",
  rejected: "Rejected",
  received: "Item received",
  refunded: "Refunded",
  withdrawn: "Withdrawn",
};
export const RETURN_REASONS: Record<string, string> = {
  defective: "Does not work",
  wrong_item: "Wrong item received",
  not_as_described: "Not as described",
  damaged: "Damaged in delivery",
  changed_mind: "No longer needed",
};

// ------------------------------------------------------------------ coupons

export type CouponKind = "percent" | "fixed";

// ---------------------------------------------------------------------- users

export type UserStatus = "active" | "suspended" | "closed";
export const USER_STATUS_LABEL: Record<UserStatus, string> = { active: "Active", suspended: "Suspended", closed: "Closed" };

export type ReviewStatus = "pending" | "approved" | "rejected";
export const REVIEW_STATUS_LABEL: Record<ReviewStatus, string> = { pending: "Pending", approved: "Published", rejected: "Hidden" };

export type MessageStatus = "new" | "open" | "closed";
export const MESSAGE_STATUS_LABEL: Record<MessageStatus, string> = { new: "New", open: "In progress", closed: "Closed" };

// ---------------------------------------------------------------- permissions

export const PERMISSIONS: Record<string, string> = {
  "dashboard.view": "See the business overview and analytics",
  "orders.view": "View orders, payments and deliveries",
  "orders.manage": "Change order status and delivery details",
  "orders.verify_payment": "Verify or reject manual payments",
  "orders.cancel": "Cancel orders",
  "orders.refund": "Record refunds and process returns",
  "products.view": "View the catalogue",
  "products.manage": "Create and edit products, variants and stock",
  "products.publish": "Publish and archive products",
  "catalog.manage": "Manage categories, brands and specification fields",
  "inventory.manage": "Adjust stock and low-stock thresholds",
  "customers.view": "View customers and their orders",
  "customers.manage": "Suspend and reactivate customers",
  "reviews.moderate": "Publish or hide reviews",
  "coupons.manage": "Create and edit coupons",
  "promotions.manage": "Manage banners and promotions",
  "homepage.manage": "Edit the homepage sections",
  "content.manage": "Edit public pages, FAQs and notices",
  "messages.manage": "Read and answer contact messages",
  "newsletter.manage": "Read the newsletter list",
  "settings.site": "Change Site Settings",
  "settings.shop": "Change Shop Settings",
  "staff.manage": "Manage staff roles and access",
  "audit.view": "Read the audit log",
  "health.view": "See system health",
};

export function hasPermission(granted: string[] | null | undefined, needed: string): boolean {
  return Boolean(granted && (granted.includes("*") || granted.includes(needed)));
}
export function hasAny(granted: string[] | null | undefined, needs: string[]): boolean {
  return needs.some((p) => hasPermission(granted, p));
}

/** The permissions each built-in role starts with. An administrator may change them. */
export const DEFAULT_ROLES: { id: string; name: string; description: string; permissions: string[] }[] = [
  { id: "role_owner", name: "Owner (super administrator)", description: "Every permission, including staff and both settings pages.", permissions: ["*"] },
  {
    id: "role_manager",
    name: "Manager",
    description: "Runs the shop day to day, without staff administration.",
    permissions: ["dashboard.view", "orders.view", "orders.manage", "orders.verify_payment", "orders.cancel", "orders.refund", "products.view", "products.manage", "products.publish", "catalog.manage", "inventory.manage", "customers.view", "customers.manage", "reviews.moderate", "coupons.manage", "promotions.manage", "homepage.manage", "content.manage", "messages.manage", "newsletter.manage", "settings.shop", "audit.view", "health.view"],
  },
  {
    id: "role_orders",
    name: "Order staff",
    description: "Packs, ships and closes orders, and checks manual payments.",
    permissions: ["dashboard.view", "orders.view", "orders.manage", "orders.verify_payment", "products.view", "inventory.manage", "customers.view", "messages.manage", "health.view"],
  },
  {
    id: "role_support",
    name: "Support staff",
    description: "Answers customers, follows deliveries and handles returns.",
    permissions: ["orders.view", "orders.refund", "customers.view", "reviews.moderate", "messages.manage"],
  },
];

// ---------------------------------------------------------------------- money

export const MAX_LINE_QUANTITY = 20;
export const MONEY_LIMIT = 2_000_000_00;

/** Money is stored as integer poisha (1 taka = 100 poisha). */
export function formatMoney(minor: number, currency = "৳"): string {
  const taka = minor / 100;
  return `${currency}${taka.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(taka) ? 0 : 2, maximumFractionDigits: 2 })}`;
}
export const toMinor = (taka: string | number): number => Math.round(Number(taka) * 100);

export const slugify = (value: string): string =>
  value.normalize("NFKD").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);

export const percentOff = (price: number, compareAt: number | null | undefined): number | null =>
  compareAt && compareAt > price ? Math.round(((compareAt - price) / compareAt) * 100) : null;

/** Stars shown as a rounded half-step. */
export const stars = (avg: number): number => Math.round(avg * 2) / 2;
