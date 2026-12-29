export const CATEGORY_PATHS: Record<string, string> = {
  smartphones: "/smartphones",
  laptops: "/laptops",
  gadgets: "/gadgets",
  "phone-accessories": "/phone-accessories",
  "laptop-accessories": "/laptop-accessories",
};
export const INFO_PAGES: Record<string, { title: string; eyebrow: string; intro: string }> = {
  about: { title: "About us", eyebrow: "The shop", intro: "One shop, one accountable seller, and a shelf we are happy to stand behind." },
  contact: { title: "Contact us", eyebrow: "Talk to us", intro: "Questions about a product, an order or a warranty claim all start here." },
  warranty: { title: "Warranty policy", eyebrow: "After the sale", intro: "What the warranty covers, what it does not, and how a claim works." },
  returns: { title: "Return and refund policy", eyebrow: "After the sale", intro: "How to send something back, and when the money comes back to you." },
  privacy: { title: "Privacy policy", eyebrow: "The fine print", intro: "What we collect, why, who can see it and what you can ask us to do." },
  terms: { title: "Terms and conditions", eyebrow: "The fine print", intro: "The rules that apply when you order from this shop." },
  delivery: { title: "Delivery policy", eyebrow: "Getting it to you", intro: "Where we deliver, how long it takes and what happens when a parcel is late." },
};
export const SORT_OPTIONS = [
  { id: "newest", label: "Newest first" },
  { id: "price_asc", label: "Price, low to high" },
  { id: "price_desc", label: "Price, high to low" },
  { id: "popular", label: "Most viewed" },
  { id: "best_selling", label: "Best selling" },
  { id: "rating", label: "Best rated" },
  { id: "name", label: "Name A–Z" },
] as const;
