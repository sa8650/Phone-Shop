import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { World, expectCode, openShop, owner, png, signUp, type Client } from "./harness";

let world: World;
let admin: Client;
beforeAll(async () => {
  world = await World.create();
  admin = await owner(world);
  await openShop(world, admin);
});
afterAll(async () => { await world.close(); });

const upload = async (client: Client, purpose: string, file: Blob = png()) => {
  const form = new FormData();
  form.set("purpose", purpose);
  form.set("file", new File([file], "photo.png"));
  return client.call("POST", "/uploads", form);
};

describe("media", () => {
  it("needs a signed-in person and the right permission", async () => {
    expectCode(await upload(world.visitor(), "product"), 401, "UNAUTHORIZED");
    const customer = await signUp(world, "picture@shop.test");
    expectCode(await upload(customer, "product", png()), 403, "FORBIDDEN");
    const own = await upload(customer, "review");
    expect(own.status).toBe(201);
    expect((await upload(customer, "evidence")).status).toBe(201);
  });

  it("checks what the file actually is", async () => {
    const fake = new Blob(["<svg onload=alert(1)></svg>"], { type: "image/svg+xml" });
    expectCode(await upload(admin, "product", fake), 415, "FILE_TYPE");
    const text = new Blob(["hello"], { type: "text/plain" });
    expectCode(await upload(admin, "product", text), 415, "FILE_TYPE");
    const huge = new Blob([new Uint8Array(9 * 1024 * 1024)], { type: "image/png" });
    const tooBig = await upload(admin, "product", huge);
    expect([413, 422, 400]).toContain(tooBig.status);
  });

  it("serves a public photo from the bucket with a long cache", async () => {
    const asset = await admin.upload("product");
    expect(asset.url).toMatch(/^\/media\/product\//);
    const res = await world.fetch(new Request(`https://shop.test${asset.url}`));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toContain("immutable");
    expect((await world.fetch(new Request("https://shop.test/media/product/2026-12/nothing.png"))).status).toBe(404);
    expect((await world.fetch(new Request("https://shop.test/media/../secrets"))).status).toBe(404);
    expect((await world.fetch(new Request("https://shop.test/api/media/asset/med_missing"))).status).toBe(404);
    const byId = await world.fetch(new Request(`https://shop.test/api/media/asset/${asset.id}`));
    expect(byId.status).toBe(200);
  });

  it("keeps payment proof private to staff who handle orders", async () => {
    const customer = await signUp(world, "proof@shop.test");
    const proof = await customer.ok("POST", "/uploads", (() => {
      const form = new FormData();
      form.set("purpose", "payment_proof");
      form.set("file", new File([png()], "slip.png"));
      return form;
    })());
    expect(proof.url).toBeNull();
    const key = (await world.one<{ object_key: string }>("SELECT object_key FROM media_assets WHERE id = ?", proof.id)).object_key;
    expect((await world.fetch(new Request(`https://shop.test/media/${key}`))).status).toBe(404);
    expectCode(await customer.get(`/admin/media/${proof.id}`), 403, "ADMIN_FORBIDDEN");
    const staff = await admin.ok("GET", `/admin/media/${proof.id}`);
    expect(staff).toBeTruthy();
  });

  it("refuses to attach a photo uploaded for something else", async () => {
    const banner = await admin.upload("banner");
    const answer = await admin.post("/admin/products", {
      name: "Misused image phone", categoryId: "cat_smartphones", description: "A phone whose photo is a banner, which must be rejected.",
      condition: "new", status: "draft", images: [{ assetId: banner.id, alt: "" }],
      variants: [{ sku: "MISUSE-1", price: 1_000_000, stock: 1 }], specs: {},
    });
    expectCode(answer, 400, "MEDIA_UNKNOWN");
  });

  it("applies an uploaded logo and favicon without a rebuild", async () => {
    const logo = await admin.upload("branding");
    await admin.ok("PUT", "/admin/settings/site", { identity: { logoAssetId: logo.id, faviconAssetId: logo.id } });
    const res = await world.fetch(new Request("https://shop.test/"));
    const html = await res.text();
    expect(html).toContain(`/api/media/asset/${logo.id}`);
    expect((await world.visitor().ok("GET", "/session")).site.logo).toBe(`/api/media/asset/${logo.id}`);
  });
});
