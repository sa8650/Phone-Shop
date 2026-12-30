import type { Condition, DeliveryMethod, OrderStatus, PaymentStatus } from "../../shared/domain";
import type { PublicBanner } from "../components/BannerStrip";

export interface PublicPaymentMethod {
  id: string; label: string; kind: "mfs" | "crypto" | "bank" | "custom"; instructions: string;
  accountNumber: string; accountName: string; bankName: string; network: string;
  requirements: ("reference" | "senderNumber" | "proof")[];
}
export interface SessionUser {
  id: string; email: string; fullName: string; phone: string | null;
  permissions: string[]; roleName: string | null; preferredDistrict: string | null;
}
export interface PublicSite {
  name: string; tagline: string; logo: string | null; favicon: string | null; appIcon: string | null;
  colors: { brand: string; accent: string; ink: string; paper: string; radius: number };
  headerLayout: "split" | "centered"; footerTone: "dark" | "light"; showConditionBadges: boolean;
  navigation: { header: NavLink[]; footer: NavLink[]; announcement: { enabled: boolean; text: string; link: string; tone: "ink" | "brand" | "accent"; position: number } };
  seo: { defaultTitle: string; defaultDescription: string; allowIndexing: boolean; titleSuffix: string };
  general: { maintenanceMode: boolean; maintenanceMessage: string; signupEnabled: boolean; emailVerificationRequired: boolean };
}
export interface NavLink { label: string; href: string }
export interface PublicShop {
  legalName: string; address: string; phone: string; supportEmail: string; openingHours: string; serviceHours: string;
  currency: { code: string; symbol: string; decimals: number };
  tax: { enabled: boolean; label: string; percent: number; included: boolean };
  paymentMethods: PublicPaymentMethod[];
  payments: {
    enabled: { id: string; label: string }[];
    instructions: Record<string, string>;
    accounts: Record<string, { number: string; type: string; bank: string; holder: string; branch: string; network: string }>;
    advanceMode: "none" | "delivery_charge" | "full" | "custom"; advanceAmount: number; codFee: number; codEnabled: boolean;
    verificationNote: string; allowProof: boolean;
  };
  delivery: { pickup: { enabled: boolean; location: string; hours: string; instructions: string }; estimate: { minDays: number; maxDays: number } };
  orders: { allowCustomerCancel: boolean };
  afterSales: { returnWindowDays: number; newWarrantyMonths: number; usedWarrantyDays: number; replacementWithinDays: number };
  policyNotes: Record<string, string>;
}
export interface SessionData {
  user: SessionUser | null; csrfToken: string; site: PublicSite; shop: PublicShop;
  counts: { cart: number; wishlist: number; notifications: number; orders: number };
}

export interface ProductCardData {
  id: string; slug: string; name: string; summary: string; condition: Condition; grade: string; badge: string;
  price: number; highPrice: number; compareAt: number | null; image: string | null; stock: number;
  category: { slug: string; name: string }; brand: string | null; brandSlug: string | null;
  rating: { average: number; count: number }; flags: { featured: boolean; newArrival: boolean; bestSeller: boolean };
  batteryHealth: number | null; publishedAt: number | null;
}
export interface Variant { id: string; name: string; sku: string; price: number; compareAt: number | null; stock: number; options: Record<string, string>; image: string | null; onSale: boolean; saleEndsAt: number | null }
export interface ProductDetailData {
  id: string; slug: string; name: string; summary: string; description: string; condition: Condition; grade: string; badge: string;
  conditionNotes: string; repairHistory: string; accessoriesIncluded: string; warrantyText: string; batteryHealth: number | null; hasOriginalBox: boolean;
  status: string; seoTitle: string; seoDescription: string; rating: { average: number; count: number; distribution: Record<string, number> };
  soldCount: number; viewCount: number; createdAt: number; publishedAt: number | null;
  category: { id: string; slug: string; name: string }; brand: { id: string; name: string; slug: string } | null;
  images: { id: string; url: string; alt: string }[]; variants: Variant[];
  specs: { key: string; label: string; value: string; unit: string; group: string }[];
  price: number; highPrice: number; stock: number; compareAt: number | null; related: ProductCardData[];
}
export interface Review { id: string; rating: number; title?: string; body: string; author: string; created_at: number; images: string[] }
export interface ProductPage { product: ProductDetailData; reviews: Review[]; specFilters: SpecFilter[] }
export interface SpecFilter { key: string; label: string; values: { value: string; count: number }[]; selected: string }

export interface CartLine {
  variantId: string; productId: string; quantity: number; name: string; slug: string; variantName: string; sku: string;
  condition: Condition; unitPrice: number; compareAt: number | null; stock: number; available: boolean;
  category: { id: string; name: string; slug: string }; brand: string | null; image: string | null; lineTotal: number; saleEndsAt: number | null;
}
export interface CouponSummary { id: string; code: string; description: string; discount: number; message: string }
export interface DeliveryOption { id: string; name: string; fee: number; minDays: number; maxDays: number }
export interface Zone { id: string; name: string; district: string; fee_minor: number; free_over_minor: number | null; min_days: number; max_days: number }
export interface CartData {
  items: CartLine[]; subtotal: number; discount: number; tax: number; deliveryFee: number; total: number; itemCount: number;
  coupon: CouponSummary | null; couponError: string | null; issues: string[];
  deliveryOptions: DeliveryOption[]; zone: DeliveryOption | null; zones: Zone[];
  pickup: { enabled: boolean; location: string; hours: string; instructions: string };
  advance: number; taxConfig: { enabled: boolean; label: string; percent: number }; currency: { symbol: string; decimals: number };
}
export interface Quote {
  subtotal: number; discount: number; tax: number; deliveryFee: number; total: number; itemCount: number;
  coupon: CouponSummary | null; couponError: string | null; issues: string[]; deliveryOptions: DeliveryOption[];
  zone: DeliveryOption | null; advance: number; paymentMethods: PublicPaymentMethod[]; codEnabled: boolean; verificationNote: string; banner?: PublicBanner | null;
}

export interface OrderItem {
  id: string; productId: string | null; variantId: string | null; slug: string; name: string; variantName: string; sku: string;
  condition: string; unitPrice: number; quantity: number; lineTotal: number; image: string | null; specs: string; reviewed: boolean;
}
export interface OrderSummary {
  id: string; number: string; invoice: string; status: OrderStatus; statusLabel: string; paymentStatus: PaymentStatus;
  paymentMethod: string; paymentMethodLabel: string; placedAt: number; updatedAt: number; deliveredAt: number | null; completedAt: number | null;
  notes: string; deliveryMethod: DeliveryMethod; deliveryMethodLabel: string; deliveryFee: number; subtotal: number; discount: number; tax: number;
  total: number; advanceExpected: number; couponCode: string; cancelReason: string; cancelNote: string; paidVerified: number; refunded: number;
  canCancel: boolean; canReview: boolean; canRequestReturn: boolean; nextStatuses: OrderStatus[];
  customer: { name: string; phone: string; email: string; address: string; district: string; area: string; division: string; postalCode: string } | null;
}
export interface PaymentRow {
  id: string; method: string; kind: string; amount_minor: number; status: string; reference: string; sender_number: string;
  proof_asset_id: string | null; proofUrl: string | null; note: string; rejection_reason: string; created_at: number; verified_at: number | null;
}
export interface DeliveryRow { id: string; courier_name: string; consignment_number: string; tracking_url: string; status: string; shipped_at: number | null; delivered_at: number | null; note: string; fee_minor: number }
export interface EventRow { id: string; type: string; from: string; to: string; message: string; actorKind: string; actor: string | null; at: number }
export interface ReturnRow { id: string; reason: string; reasonLabel: string; details: string; status: string; refund_amount_minor: number; decision_note: string; created_at: number; order_item_id: string }
export interface OrderDetail { order: OrderSummary; items: OrderItem[]; events: EventRow[]; payments: PaymentRow[]; deliveries: DeliveryRow[]; returns: ReturnRow[]; paymentMethodDetails: PublicPaymentMethod | null }
export interface OrderMessage { orderNumber: string; accessToken?: string; path?: string; duplicate?: boolean }

export interface Address { id: string; label: string; full_name: string; phone: string; address_line: string; district: string; area: string; postal_code: string; is_default: number }
export interface AccountData {
  user: { id: string; email: string; full_name: string; phone: string | null; marketing_opt_in: number; created_at: number };
  addresses: Address[]; counts: { orders: number; wishlist: number; reviews: number; notifications: number };
  recent: { id: string; order_number: string; status: string; total_minor: number; created_at: number }[];
}
export interface NotificationRow { id: string; title: string; body: string; link: string; created_at: number; read_at: number | null; kind: string }
