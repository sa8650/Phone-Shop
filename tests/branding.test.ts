import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openShop, owner, World, type Client } from "./harness";

let world: World;
let admin: Client;
beforeAll(async () => {
  world = await World.create();
  admin = await owner(world);
  await openShop(world, admin);
});
afterAll(async () => { await world.close(); });

const page = async (path: string) => {
  const res = await world.fetch(new Request(`https://shop.test${path}`));
  return { status: res.status, html: await res.text() };
};

const boot = (html: string): { site: { name: string; logo: string | null; seo: { defaultTitle: string; titleSuffix?: string } }; title: string } => {
  const match = /<script type="application\/json" id="voltra-brand">([\s\S]*?)<\/script>/.exec(html);
  expect(match, "the shell embeds its branding for the first paint").toBeTruthy();
  return JSON.parse(match![1]!);
};

describe("branding before the first API call", () => {
  it("ships the built-in name and logo only while nothing is configured", async () => {
    const { html } = await page("/");
    expect(html).toContain("<title>Voltra</title>");
    expect(boot(html).site).toMatchObject({ name: "Voltra", logo: null });
    expect(html).toContain('<meta name="application-name" content="Voltra">');
  });

  it("carries an administrator's name, logo and title into the shell", async () => {
    const logo = await admin.upload("branding");
    await admin.ok("PUT", "/admin/settings/site", {
      identity: { siteName: "Nokta Phones", logoAssetId: logo.id, faviconAssetId: logo.id, appIconAssetId: logo.id },
      seo: { defaultTitle: "", titleSuffix: "" },
    });
    const { html } = await page("/");
    const brand = boot(html);
    expect(brand.site.name).toBe("Nokta Phones");
    expect(brand.site.logo).toBe(`/api/media/asset/${logo.id}`);
    expect(brand.title).toBe("Nokta Phones");
    expect(html).toContain("<title>Nokta Phones</title>");
    expect(html).toContain('<meta name="application-name" content="Nokta Phones">');
    expect(html).toContain(`<link rel="icon" href="https://shop.test/api/media/asset/${logo.id}" sizes="any">`);
    expect(html).not.toContain("<title>Voltra</title>");
  });

  it("keeps a deliberately typed title instead of replacing it with the shop name", async () => {
    await admin.ok("PUT", "/admin/settings/site", { seo: { defaultTitle: "Phones worth keeping", titleSuffix: "Nokta" } });
    const { html } = await page("/");
    expect(html).toContain("<title>Phones worth keeping</title>");
    expect(boot(html).site.seo.defaultTitle).toBe("Phones worth keeping");
    const productPage = await page("/shop");
    expect(productPage.html).toContain("<title>Shop all products | Nokta</title>");
  });

  it("gives the session the same resolved title and logo", async () => {
    const session = await admin.ok("GET", "/session");
    expect(session.site.name).toBe("Nokta Phones");
    expect(session.site.logo).toBeTruthy();
    expect(session.site.seo.defaultTitle).toBe("Phones worth keeping");
    // Subpage titles use the typed suffix on the server, so the session has to carry the same one
    // or the first client-side title change would put the shop name back.
    expect(session.site.seo.titleSuffix).toBe("Nokta");
    const brand = boot((await page("/")).html);
    expect((brand.site.seo as { titleSuffix?: string }).titleSuffix).toBe("Nokta");
  });

  it("names the installed app after the shop", async () => {
    const res = await world.fetch(new Request("https://shop.test/manifest.webmanifest"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("manifest");
    const manifest = await res.json() as { name: string; icons: { src: string }[] };
    expect(manifest.name).toBe("Nokta Phones");
    expect(manifest.icons[0]!.src).toContain("/api/media/asset/");
  });
});
