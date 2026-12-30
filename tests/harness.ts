import { readdirSync, readFileSync } from "node:fs";
import { expect, vi } from "vitest";
import { getPlatformProxy } from "wrangler";
import { app } from "../server/app";
import type { Bindings } from "../server/env";
import { Db } from "../server/lib/db";
import { getSettings } from "../server/lib/settings";

/**
 * Runs the real application against local D1 and R2. Only Brevo is replaced, so tests can read
 * the codes that would have been emailed and assert that nothing was actually sent.
 */
export interface Mail { from: { name: string; email: string }; to: string; subject: string; text: string }
export interface Reply<T = any> { status: number; body: T; headers: Headers }

const ORIGIN = "https://shop.test";
const SHELL = "<!doctype html><html><head><!--head--><title>x</title><!--/head--></head><body><div id=\"root\"></div></body></html>";
let nextIp = 1;

export class World {
  mails: Mail[] = [];
  files = new Map<string, Uint8Array>();
  brevo: Record<string, { status: number; body: unknown }> = {
    "/senders": { status: 200, body: { senders: [{ email: "shop@shop.test", active: true }] } },
    "/senders/domains": { status: 200, body: { domains: [] } },
  };
  errors: string[] = [];
  private pending: Promise<unknown>[] = [];
  private constructor(readonly env: Bindings, private readonly stop: () => Promise<void>) {}

  static async create(options: { sender?: string } = { sender: "shop@shop.test" }): Promise<World> {
    // Only Date is faked, so cooldowns and expiry can be tested without waiting.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-20T06:00:00Z") });
    const proxy = await getPlatformProxy<Bindings>({ configPath: "wrangler.toml", persist: false, envFiles: [] });
    const env: Bindings = {
      DB: proxy.env.DB, STORAGE: proxy.env.STORAGE,
      ASSETS: { fetch: async () => new Response(SHELL, { headers: { "content-type": "text/html" } }) } as unknown as Fetcher,
      SESSION_SECRET: "test-session-secret-0123456789abcdef", ADMIN_SETUP_TOKEN: "test-admin-setup-token",
      BREVO_API_KEY: "test-brevo-key",
    };
    const dir = new URL("../migrations/", import.meta.url);
    for (const file of readdirSync(dir).sort()) {
      const statements = readFileSync(new URL(file, dir), "utf8").split(/;\s*\n/).map((s) => s.trim()).filter(Boolean);
      for (let i = 0; i < statements.length; i += 40) await env.DB.batch(statements.slice(i, i + 40).map((s) => env.DB.prepare(s)));
    }
    if (options.sender) {
      await env.DB.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('site', ?, 0)").bind(JSON.stringify({ email: { senderEmail: options.sender } })).run();
    }
    await getSettings(new Db(env.DB), true);
    const world = new World(env, () => proxy.dispose());
    vi.spyOn(console, "error").mockImplementation((...args) => void world.errors.push(args.join(" ")));
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      if (!String(input).startsWith("https://api.brevo.com/")) throw new Error(`Unexpected request to ${String(input)}`);
      const path = String(input).slice("https://api.brevo.com/v3".length);
      const reply = world.brevo[path];
      if (reply) return Response.json(reply.body, { status: reply.status });
      if (path !== "/smtp/email") throw new Error(`Unexpected Brevo request to ${path}`);
      const body = JSON.parse(init!.body as string) as { sender: Mail["from"]; to: { email: string }[]; subject: string; textContent: string };
      world.mails.push({ from: body.sender, to: body.to[0]!.email, subject: body.subject, text: body.textContent });
      return new Response("{}", { status: 201 });
    });
    return world;
  }

  async close(): Promise<void> {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    await this.stop();
    expect(this.errors, "server errors during the test").toEqual([]);
  }
  advance(seconds: number): void { vi.setSystemTime(Date.now() + seconds * 1000); }
  async settle(): Promise<void> { while (this.pending.length) await Promise.allSettled(this.pending.splice(0)); }
  async fetch(request: Request): Promise<Response> {
    const res = await app.fetch(request, this.env, { waitUntil: (p: Promise<unknown>) => void this.pending.push(p), passThroughOnException() {}, props: {} } as ExecutionContext);
    await this.settle();
    return res;
  }
  one<T = any>(sql: string, ...params: unknown[]): Promise<T> { return this.env.DB.prepare(sql).bind(...params).first() as Promise<T>; }
  async all<T = any>(sql: string, ...params: unknown[]): Promise<T[]> { return (await this.env.DB.prepare(sql).bind(...params).all()).results as T[]; }
  run(sql: string, ...params: unknown[]) { return this.env.DB.prepare(sql).bind(...params).run(); }
  code(to: string): string {
    const mail = this.mails.findLast((m) => m.to === to && /^\d{6} is your/.test(m.subject));
    if (!mail) throw new Error(`No code was emailed to ${to}`);
    return mail.subject.slice(0, 6);
  }
  visitor(): Client { return new Client(this); }
}

/** One browser: its own cookies, address and CSRF token. */
export class Client {
  cookies = new Map<string, string>();
  csrf = "guest";
  readonly ip = `10.0.${nextIp >> 8}.${nextIp++ & 255}`;
  constructor(readonly world: World) {}

  async raw(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
    const init: RequestInit = {
      method,
      headers: { "cf-connecting-ip": this.ip, cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "), ...(method === "GET" ? {} : { "x-csrf-token": this.csrf, origin: ORIGIN }), ...headers },
    };
    if (body instanceof FormData) init.body = body;
    else if (body !== undefined) { init.body = JSON.stringify(body); (init.headers as Record<string, string>)["content-type"] = "application/json"; }
    const res = await this.world.fetch(new Request(ORIGIN + path, init));
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(";");
      const [name, ...value] = pair!.split("=");
      if (value.join("=")) this.cookies.set(name!, value.join("="));
      else this.cookies.delete(name!);
    }
    return res;
  }
  async call(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<Reply> {
    const res = await this.raw(method, `/api${path}`, body, headers);
    const text = await res.text();
    return { status: res.status, headers: res.headers, body: /json/.test(res.headers.get("content-type") ?? "") ? JSON.parse(text) : text };
  }
  get = (path: string, headers?: Record<string, string>) => this.call("GET", path, undefined, headers);
  post = (path: string, body: unknown = {}, headers?: Record<string, string>) => this.call("POST", path, body, headers);
  put = (path: string, body: unknown = {}) => this.call("PUT", path, body);
  patch = (path: string, body: unknown = {}) => this.call("PATCH", path, body);
  delete = (path: string) => this.call("DELETE", path);

  async ok<T = any>(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
    const r = await this.call(method, path, body, headers);
    if (r.status >= 300) throw new Error(`${method} ${path} → ${r.status} ${JSON.stringify(r.body)}`);
    return r.body as T;
  }
  async refresh(): Promise<any> { const s = await this.ok("GET", "/session"); this.csrf = s.csrfToken; return s; }
  async upload(purpose: string, file: Blob = png()): Promise<{ id: string; url: string | null }> {
    const form = new FormData();
    form.set("purpose", purpose);
    form.set("file", new File([file], "picture.png"));
    return this.ok("POST", "/uploads", form);
  }
}

export const png = (width = 64, height = 64): Blob => {
  const bytes = new Uint8Array(64);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(bytes.buffer).setUint32(16, width);
  new DataView(bytes.buffer).setUint32(20, height);
  return new Blob([bytes], { type: "image/png" });
};

export const PASSWORD = "correct-horse-9";
export async function signUp(world: World, email: string, fullName = "Test Person", phone = "01712345678"): Promise<Client> {
  const client = world.visitor();
  await client.ok("POST", "/auth/register", { fullName, email, password: PASSWORD, phone, acceptTerms: true });
  await client.ok("POST", "/auth/verify-email", { email, code: world.code(email) });
  await client.refresh();
  return client;
}
export async function signIn(world: World, email: string, password = PASSWORD): Promise<Client> {
  const client = world.visitor();
  await client.ok("POST", "/auth/login", { email, password });
  await client.refresh();
  return client;
}
export async function owner(world: World, email = "owner@shop.test"): Promise<Client> {
  const admin = world.visitor();
  await admin.ok("POST", "/auth/admin-setup", { token: "test-admin-setup-token", fullName: "Shop Owner", email, password: PASSWORD });
  await admin.refresh();
  return admin;
}

export const ADDRESS = { fullName: "Karim Ahmed", phone: "01912345678", addressLine: "Flat 3B, House 12, Road 5", district: "Dhaka", area: "Dhanmondi", postalCode: "1205", instructions: "" };
let key = 1;
export const orderKey = () => `order-key-${String(key++).padStart(10, "0")}`;

/** Sets up the two things an order needs: a delivery zone and an enabled payment method. */
export async function openShop(_world: World, admin: Client): Promise<void> {
  const zones = await admin.ok<{ zones: unknown[] }>("GET", "/admin/zones");
  if (!zones.zones.length) {
    await admin.ok("POST", "/admin/zones", { name: "Dhaka city", district: "Dhaka", fee: 6000, freeOver: 50_000_000, minDays: 1, maxDays: 2, isActive: true });
    await admin.ok("POST", "/admin/zones", { name: "Everywhere else", district: "", fee: 12000, minDays: 2, maxDays: 5, isActive: true });
  }
  await admin.ok("PUT", "/admin/settings/shop", {
    payments: {
      cod: { enabled: true, advanceMode: "none", advanceAmount: 0, codFee: 0, instructions: "" },
      bkash: { enabled: true, instructions: "Send money, then enter the transaction ID.", accountNumber: "01700000000", accountType: "Personal" },
      allowCustomerPaymentProof: true,
    },
    delivery: { pickupEnabled: true, pickupLocation: "Shop", pickupHours: "10am to 8pm", pickupInstructions: "" },
  });
  // Manual methods now live in their own table, so the fixture activates bKash the same way an admin would.
  const { methods } = await admin.ok<{ methods: { id: string; code: string; label: string; kind: string; instructions: string; accountNumber: string; accountName: string; bankName: string; network: string; requirements: string[]; position: number; isActive: boolean }[] }>("GET", "/admin/payment-methods");
  const bkash = methods.find((method) => method.code === "bkash");
  if (bkash) {
    await admin.ok("PUT", `/admin/payment-methods/${bkash.id}`, {
      label: bkash.label, kind: bkash.kind, instructions: bkash.instructions, accountNumber: bkash.accountNumber,
      accountName: bkash.accountName, bankName: bkash.bankName, network: bkash.network,
      requirements: ["reference", "senderNumber"], position: bkash.position, isActive: true,
    });
  } else {
    await admin.ok("POST", "/admin/payment-methods", {
      label: "bKash", kind: "mfs", instructions: "Send money, then enter the transaction ID.",
      accountNumber: "01700000000", requirements: ["reference", "senderNumber"], position: 10, isActive: true,
    });
  }
}

let sku = 1;
export interface Listed { id: string; slug: string; variantId: string; sku: string }

/** A brand new product with its own stock, so one test can never starve another. */
export async function freshProduct(_world: World, admin: Client, options: { stock?: number; price?: number; condition?: "new" | "used" } = {}): Promise<Listed> {
  const n = sku + 100;
  const condition = options.condition ?? "new";
  return listProduct(_world, admin, {
    name: `Test Phone ${n}`,
    condition,
    ...(condition === "used" ? { conditionGrade: "a", batteryHealth: 88, conditionNotes: "Small mark on the frame.", accessoriesIncluded: "Cable", warrantyText: "3 month warranty" } : {}),
  }, { price: options.price ?? 5_000_000, stock: options.stock ?? 20, sku: `SKU-FRESH-${n}` });
}
export async function listProduct(world: World, admin: Client, overrides: Record<string, unknown> = {}, variant: Record<string, unknown> = {}): Promise<Listed> {
  const image = await admin.upload("product");
  const skuName = `SKU-${sku++}`;
  const { id, slug } = await admin.ok("POST", "/admin/products", {
    name: "Samsung Galaxy S24 256 GB", categoryId: "cat_smartphones", brandId: "brd_samsung",
    summary: "Flagship phone with a bright display.", description: "A compact flagship with a bright AMOLED display and a long battery life.",
    condition: "new", images: [{ assetId: image.id, alt: "Phone" }], status: "published",
    variants: [{ name: "256 GB · Black", sku: skuName, price: 12_000_000, stock: 5, options: { storage: "256 GB", color: "Black" }, ...variant }],
    specs: { processor: "Snapdragon 8 Gen 3", ram: "8 GB", storage: "256 GB" },
    ...overrides,
  });
  const variantId = (await world.one("SELECT id FROM product_variants WHERE product_id = ? ORDER BY position", id)).id;
  return { id, slug, variantId, sku: skuName };
}

export async function buy(client: Client, options: { variantId?: string; quantity?: number; paymentMethod?: string; district?: string; area?: string; expectedTotal?: number; couponCode?: string } = {}): Promise<Reply> {
  if (options.variantId) await client.ok("POST", "/cart/items", { variantId: options.variantId, quantity: options.quantity ?? 1 });
  const district = options.district ?? "Dhaka";
  const area = options.area ?? "Dhanmondi";
  const quote = await client.ok("GET", `/checkout/quote?district=${encodeURIComponent(district)}&method=courier`);
  return client.post("/checkout", {
    idempotencyKey: orderKey(),
    address: { ...ADDRESS, district, area },
    email: "buyer@shop.test", notes: "", deliveryMethod: "courier", paymentMethod: options.paymentMethod ?? "cod",
    couponCode: options.couponCode ?? "", expectedTotal: options.expectedTotal ?? quote.total,
  });
}

/** Walks a paid order through the real status machine, then records a delivery. */
export async function ship(admin: Client, orderId: string, options: { courier?: string; consignment?: string; skip?: string[] } = {}): Promise<void> {
  for (const status of ["confirmed", "processing", "ready_to_ship", "shipped", "out_for_delivery", "delivered"]) {
    if (options.skip?.includes(status)) continue;
    const r = await admin.post(`/admin/orders/${orderId}/status`, { status, note: "" });
    if (r.status >= 300 && r.body?.error?.code !== "INVALID_TRANSITION") throw new Error(`status ${status}: ${JSON.stringify(r.body)}`);
  }
  const d = await admin.post(`/admin/orders/${orderId}/delivery`, {
    courierName: options.courier ?? "Pathao", consignmentNumber: options.consignment ?? "PT-4400", trackingUrl: "https://pathao.com/track/PT-4400", status: "delivered", fee: 0, note: "",
  });
  if (d.status >= 300) throw new Error(`delivery: ${JSON.stringify(d.body)}`);
}

/** Accepts a submitted payment, which is the only way an order becomes paid. */
export async function verifyPayment(admin: Client, orderId: string): Promise<void> {
  const detail = await admin.ok("GET", `/admin/orders/${orderId}`);
  const pending = detail.payments.find((p: { status: string }) => p.status === "awaiting_verification");
  if (!pending) throw new Error("No payment is waiting for verification");
  await admin.ok("POST", `/admin/orders/${orderId}/payments/${pending.id}/decision`, { decision: "verified", note: "Matched in the wallet statement" });
}

export function expectCode(reply: Reply, status: number, code: string): void {
  expect({ status: reply.status, code: reply.body?.error?.code }, JSON.stringify(reply.body)).toEqual({ status, code });
}
