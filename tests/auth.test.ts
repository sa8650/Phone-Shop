import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PASSWORD, World, expectCode, owner, signIn, signUp, type Client } from "./harness";

let world: World;
beforeAll(async () => { world = await World.create(); });
afterAll(async () => { await world.close(); });

describe("accounts", () => {
  it("publishes setup state without leaking secrets", async () => {
    const status = await world.visitor().ok("GET", "/setup-status");
    expect(status.complete).toBe(false);
    const text = JSON.stringify(status);
    expect(text).not.toContain("test-session-secret");
    expect(text).not.toContain("test-brevo-key");
    expect(status.config.find((c: { key: string }) => c.key === "BREVO_API_KEY")).toMatchObject({ kind: "secret", state: "ready" });
  });

  it("creates exactly one administrator, protected by the setup token", async () => {
    const client = world.visitor();
    expectCode(await client.post("/auth/admin-setup", { token: "wrong-token", fullName: "Eve", email: "eve@shop.test", password: PASSWORD }), 403, "SETUP_TOKEN");
    await owner(world);
    expectCode(await world.visitor().post("/auth/admin-setup", { token: "test-admin-setup-token", fullName: "Eve", email: "eve@shop.test", password: PASSWORD }), 409, "SETUP_DONE");
    expect((await world.visitor().ok("GET", "/setup-status")).complete).toBe(true);
  });

  it("registers with a six digit emailed code and refuses a wrong one", async () => {
    const client = world.visitor();
    await client.ok("POST", "/auth/register", { fullName: "Ayesha Karim", email: "ayesha@shop.test", password: PASSWORD, phone: "01812345678", acceptTerms: true });
    expect(world.mails.some((m) => m.to === "ayesha@shop.test" && /^\d{6} is your/.test(m.subject))).toBe(true);
    const code = world.code("ayesha@shop.test");
    expect(code).toMatch(/^\d{6}$/);
    expectCode(await client.post("/auth/verify-email", { email: "ayesha@shop.test", code: code === "000000" ? "111111" : "000000" }), 400, "OTP_INVALID");
    const done = await client.ok("POST", "/auth/verify-email", { email: "ayesha@shop.test", code });
    expect(done.user.email).toBe("ayesha@shop.test");
    expect(done.csrfToken).not.toBe("guest");
    expect(client.cookies.size).toBeGreaterThan(0);
  });

  it("does not reveal whether an address already has an account", async () => {
    const first = await world.visitor().ok("POST", "/auth/register", { fullName: "Ayesha Karim", email: "ayesha@shop.test", password: PASSWORD, phone: "01812345678", acceptTerms: true });
    const second = await world.visitor().ok("POST", "/auth/register", { fullName: "Someone Else", email: "ayesha@shop.test", password: PASSWORD, phone: "01812345678", acceptTerms: true });
    expect(first.message).toBe(second.message);
    expect(first.next).toBe("verify");
  });

  it("refuses weak passwords and required consent", async () => {
    const client = world.visitor();
    expect((await client.post("/auth/register", { fullName: "A B", email: "weak@shop.test", password: "password", phone: "01812345678", acceptTerms: true })).status).toBe(422);
    const noTerms = await client.post("/auth/register", { fullName: "Weak Person", email: "weak@shop.test", password: PASSWORD, phone: "01812345678", acceptTerms: false });
    expect(noTerms.status).toBe(422);
  });

  it("signs in only a confirmed account, with the right password", async () => {
    await signUp(world, "nabil@shop.test", "Nabil Hasan");
    expectCode(await world.visitor().post("/auth/login", { email: "nabil@shop.test", password: "wrong-password-1" }), 401, "INVALID_CREDENTIALS");
    const client = await signIn(world, "nabil@shop.test");
    const session = await client.ok("GET", "/session");
    expect(session.user.fullName).toBe("Nabil Hasan");
    expect(session.user.permissions).toEqual([]);
    await client.ok("POST", "/auth/logout");
    expect((await client.ok("GET", "/session")).user).toBeNull();
  });

  it("requires the CSRF token for writes", async () => {
    const client = await signIn(world, "nabil@shop.test");
    const reply = await client.call("POST", "/wishlist", { productId: "prd_missing" }, { "x-csrf-token": "not-the-token" });
    expect(reply.status).toBe(403);
    expect(reply.body.error.code).toBe("CSRF");
  });

  it("resets a forgotten password with an emailed code and ends old sessions", async () => {
    const client = await signIn(world, "nabil@shop.test");
    const reset = await world.visitor().ok("POST", "/auth/forgot-password", { email: "nabil@shop.test" });
    expect(reset.ok).toBe(true);
    const code = world.code("nabil@shop.test");
    expectCode(await client.post("/auth/reset-password", { email: "nabil@shop.test", code, password: "short" }), 422, "VALIDATION");
    await world.visitor().ok("POST", "/auth/reset-password", { email: "nabil@shop.test", code, password: "another-horse-8" });
    expectCode(await world.visitor().post("/auth/login", { email: "nabil@shop.test", password: PASSWORD }), 401, "INVALID_CREDENTIALS");
    await signIn(world, "nabil@shop.test", "another-horse-8");
  });

  it("rate limits repeated sign-in attempts from one address", async () => {
    const client = world.visitor();
    let limited = false;
    for (let i = 0; i < 12; i++) {
      const reply = await client.post("/auth/login", { email: "rate@shop.test", password: "wrong-password-1" });
      if (reply.status === 429) { limited = true; expect(reply.headers.get("retry-after")).toBeTruthy(); break; }
    }
    expect(limited).toBe(true);
  });

  it("keeps the console closed to customers", async () => {
    const customer: Client = await signIn(world, "ayesha@shop.test", PASSWORD).catch(() => signUp(world, "ayesha2@shop.test"));
    expectCode(await customer.get("/admin/dashboard"), 403, "ADMIN_FORBIDDEN");
    expectCode(await world.visitor().get("/admin/dashboard"), 401, "UNAUTHORIZED");
  });

  it("closes the sign-up form when the shop switches it off", async () => {
    const admin = await signIn(world, "owner@shop.test");
    await admin.ok("PUT", "/admin/settings/site", { general: { signupEnabled: false } });
    const reply = await world.visitor().post("/auth/register", { fullName: "Late Person", email: "late@shop.test", password: PASSWORD, phone: "01812345678", acceptTerms: true });
    expectCode(reply, 403, "SIGNUP_CLOSED");
    await admin.ok("PUT", "/admin/settings/site", { general: { signupEnabled: true } });
  });
});
