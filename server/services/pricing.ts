import { isArea, isDistrict } from "../../shared/locations";
import type { Db } from "../lib/db";
import { AppError, badRequest, conflict } from "../lib/errors";
import type { ShopSettings } from "../../shared/settings";

/** SQL for the price a customer actually pays, honouring a scheduled sale window. */
export const effectivePrice = (alias: string, now: number): string =>
  `CASE WHEN ${alias}.sale_price_minor IS NOT NULL
     AND (${alias}.sale_starts_at IS NULL OR ${alias}.sale_starts_at <= ${now})
     AND (${alias}.sale_ends_at IS NULL OR ${alias}.sale_ends_at > ${now})
   THEN ${alias}.sale_price_minor ELSE ${alias}.price_minor END`;

export const isOnSale = (alias: string, now: number): string =>
  `CASE WHEN ${alias}.sale_price_minor IS NOT NULL
     AND (${alias}.sale_starts_at IS NULL OR ${alias}.sale_starts_at <= ${now})
     AND (${alias}.sale_ends_at IS NULL OR ${alias}.sale_ends_at > ${now})
   THEN 1 ELSE 0 END`;

export interface Zone { id: string; name: string; district: string; fee_minor: number; free_over_minor: number | null; min_days: number; max_days: number; instructions: string }

/** The most specific active zone for a district, else the catch-all zone with an empty district. */
export function findZone(db: Db, district: string): Promise<Zone | null> {
  return db.one<Zone>(
    `SELECT id, name, district, fee_minor, free_over_minor, min_days, max_days, instructions FROM delivery_zones
     WHERE is_active = 1 AND (district = ? OR district = '') ORDER BY CASE WHEN district = ? THEN 0 ELSE 1 END, position, fee_minor LIMIT 1`,
    district, district,
  );
}

export interface DeliveryOption { id: string; name: string; fee: number; minDays: number; maxDays: number }

export interface DeliveryQuote { options: DeliveryOption[]; pickup: { enabled: boolean; fee: number } }

/** Delivery prices for a district, plus store pickup when the shop offers it. No browser number is trusted. */
export async function deliveryQuote(db: Db, shop: ShopSettings, district: string, subtotal: number): Promise<DeliveryQuote> {
  const zone = await findZone(db, district);
  const options: DeliveryOption[] = [];
  if (zone) {
    const free = zone.free_over_minor !== null && subtotal >= zone.free_over_minor;
    options.push({ id: zone.id, name: zone.name, fee: free ? 0 : zone.fee_minor, minDays: zone.min_days, maxDays: zone.max_days });
  }
  return { options, pickup: { enabled: shop.delivery.pickupEnabled, fee: 0 } };
}

export const taxFor = (shop: ShopSettings, subtotalAfterDiscount: number): number => {
  if (!shop.pricing.taxEnabled || shop.pricing.taxPercent <= 0) return 0;
  if (shop.pricing.taxIncluded) return Math.round(subtotalAfterDiscount * (shop.pricing.taxPercent / (100 + shop.pricing.taxPercent)));
  return Math.round(subtotalAfterDiscount * (shop.pricing.taxPercent / 100));
};

export const validateDistrictArea = (district: string, area: string): void => {
  if (!isDistrict(district)) throw new AppError(422, "VALIDATION", "Choose a district from the list.", { fields: { district: "Choose a district from the list." } });
  if (!isArea(district, area)) throw new AppError(422, "VALIDATION", "Choose a city or upazila in this district.", { fields: { area: "Choose a city or upazila in this district." } });
};

// ------------------------------------------------------------------- coupons

export interface CouponRow {
  id: string; code: string; description: string; kind: "percent" | "fixed"; percent_off: number | null; amount_off_minor: number | null;
  min_order_minor: number; max_discount_minor: number | null; starts_at: number | null; ends_at: number | null;
  usage_limit: number | null; per_customer_limit: number | null; used_count: number; is_active: number;
}
export interface CouponLine { productId: string; categoryId: string; lineTotal: number }
export interface AppliedCoupon { coupon: CouponRow; discount: number; message: string }

/** Applies a code to a basket. Every rule is checked here, on the server, and again when the order is written. */
export async function applyCoupon(db: Db, code: string, lines: CouponLine[], subtotal: number, buyerKey: string, now = Date.now()): Promise<{ coupon: AppliedCoupon | null; error: string | null }> {
  const clean = code.trim().toUpperCase();
  if (!clean) return { coupon: null, error: null };
  const coupon = await db.one<CouponRow>("SELECT * FROM coupons WHERE code = ? COLLATE NOCASE", clean);
  if (!coupon) return { coupon: null, error: "That coupon code does not exist." };
  if (!coupon.is_active) return { coupon: null, error: "That coupon is no longer available." };
  if (coupon.starts_at && coupon.starts_at > now) return { coupon: null, error: "That coupon is not active yet." };
  if (coupon.ends_at && coupon.ends_at < now) return { coupon: null, error: "That coupon has expired." };
  if (coupon.usage_limit !== null && coupon.used_count >= coupon.usage_limit) return { coupon: null, error: "That coupon has reached its usage limit." };
  if (subtotal < coupon.min_order_minor) return { coupon: null, error: `Spend at least ${(coupon.min_order_minor / 100).toLocaleString("en-IN")} taka to use this coupon.` };

  const perCustomer = await db.one<{ n: number }>(
    "SELECT COUNT(*) n FROM coupon_uses u JOIN orders o ON o.id = u.order_id WHERE u.coupon_id = ? AND (u.user_id = ? OR o.phone = ?) AND o.status <> 'cancelled'",
    coupon.id, buyerKey.startsWith("usr_") ? buyerKey : "", buyerKey,
  );
  if (coupon.per_customer_limit !== null && (perCustomer?.n ?? 0) >= coupon.per_customer_limit) return { coupon: null, error: "You have already used this coupon as often as it allows." };

  const [restrictedCategories, restrictedProducts] = await Promise.all([
    db.all<{ category_id: string }>("SELECT category_id FROM coupon_categories WHERE coupon_id = ?", coupon.id),
    db.all<{ product_id: string }>("SELECT product_id FROM coupon_products WHERE coupon_id = ?", coupon.id),
  ]);
  const categoryIds = new Set(restrictedCategories.map((r) => r.category_id));
  const productIds = new Set(restrictedProducts.map((r) => r.product_id));
  const eligible = lines.filter((l) => (!productIds.size || productIds.has(l.productId)) && (!categoryIds.size || categoryIds.has(l.categoryId)));
  const eligibleTotal = eligible.reduce((sum, l) => sum + l.lineTotal, 0);
  if (!eligible.length) return { coupon: null, error: "This coupon does not apply to anything in your cart." };

  let discount = coupon.kind === "percent" ? Math.floor((eligibleTotal * (coupon.percent_off ?? 0)) / 100) : Math.min(coupon.amount_off_minor ?? 0, eligibleTotal);
  if (coupon.max_discount_minor !== null) discount = Math.min(discount, coupon.max_discount_minor);
  discount = Math.max(0, Math.min(discount, subtotal));
  if (discount <= 0) return { coupon: null, error: "This coupon does not reduce anything in your cart." };
  return { coupon: { coupon, discount, message: `${coupon.code} applied` }, error: null };
}

/** Called once per order, inside the same transaction. Returns the statement that proves the limit still allows it. */
export const couponUseStatement = (db: Db, couponId: string, orderId: string, userId: string | null, discount: number, now: number, phone: string): D1PreparedStatement =>
  db.stmt(
    `INSERT INTO coupon_uses (id, coupon_id, order_id, user_id, discount_minor, created_at)
     SELECT 'cpu_' || lower(hex(randomblob(11))), c.id, ?, ?, ?, ? FROM coupons c
     WHERE c.id = ? AND c.is_active = 1 AND (c.usage_limit IS NULL OR c.used_count < c.usage_limit)
       AND (c.per_customer_limit IS NULL OR (SELECT COUNT(*) FROM coupon_uses u JOIN orders o ON o.id = u.order_id WHERE u.coupon_id = c.id AND (u.user_id = ? OR o.phone = ?) AND o.status <> 'cancelled') < c.per_customer_limit)`,
    orderId, userId, discount, now, couponId, userId ?? "", phone,
  );

export const couponIncrementStatement = (db: Db, couponId: string, now: number): D1PreparedStatement =>
  db.stmt("UPDATE coupons SET used_count = used_count + 1, updated_at = ? WHERE id = ?", now, couponId);

/** Rejects the whole order when the coupon row was not written, so a limit cannot be overshot. */
export const couponGuardStatement = (db: Db, orderId: string, couponId: string): D1PreparedStatement =>
  db.stmt("UPDATE orders SET coupon_id = coupon_id WHERE id = ? AND EXISTS (SELECT 1 FROM coupon_uses WHERE order_id = ? AND coupon_id = ?)", orderId, orderId, couponId);

export function assertCouponApplied(changes: number): void {
  if (!changes) throw conflict("This coupon can no longer be used. Remove it and order again.", "COUPON_UNAVAILABLE");
}

export const requireDistrictForDelivery = (district: string, area: string): void => {
  if (!district) throw badRequest("Choose a delivery district.", "DISTRICT_REQUIRED");
  validateDistrictArea(district, area);
};
