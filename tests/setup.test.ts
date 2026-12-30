import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PASSWORD, World } from "./harness";

let world: World;
beforeAll(async () => { world = await World.create(); });
afterAll(async () => { await world.close(); });

describe("first-run setup", () => {
  it("takes the shop's name during setup so the shop never introduces itself as the built-in name", async () => {
    const admin = world.visitor();
    const done = await admin.ok("POST", "/auth/admin-setup", { token: "test-admin-setup-token", fullName: "Shop Owner", email: "owner@shop.test", password: PASSWORD, shopName: "  Nokta Phones  " });
    expect(done.site.name).toBe("Nokta Phones");
    expect((await world.visitor().ok("GET", "/session")).site.name).toBe("Nokta Phones");
    expect(await (await world.fetch(new Request("https://shop.test/"))).text()).toContain("<title>Nokta Phones</title>");
  });

  it("keeps the built-in name when setup is left without a shop name", async () => {
    const other = await World.create();
    try {
      const first = other.visitor();
      const done = await first.ok("POST", "/auth/admin-setup", { token: "test-admin-setup-token", fullName: "Shop Owner", email: "owner@shop.test", password: PASSWORD });
      expect(done.site.name).toBe("Voltra");
      expect((await other.visitor().ok("GET", "/session")).site.name).toBe("Voltra");
      expect(await (await other.fetch(new Request("https://shop.test/"))).text()).toContain("<title>Voltra</title>");
    } finally { await other.close(); }
  });
});
