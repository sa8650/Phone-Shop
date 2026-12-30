// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

/**
 * The first paint happens before /api/session can answer. These tests inject the same JSON block
 * the server writes into the shell and prove React paints that branding, not the shipped defaults.
 */
let root: Root | null = null;
let host: HTMLDivElement;

const brand = {
  site: {
    name: "Nokta Phones", tagline: "Dhaka's phone shop", logo: "/api/media/asset/med_logo", favicon: "/api/media/asset/med_icon",
    appIcon: null, colors: { brand: "#0f766e", accent: "#fbbf24", ink: "#0b1220", paper: "#f8fafc", radius: 10 },
    headerLayout: "split", footerTone: "dark", showConditionBadges: true,
    navigation: { header: [{ label: "Phones", href: "/smartphones" }], footer: [], announcement: { enabled: false, text: "", link: "", tone: "ink", position: 0 } },
    seo: { defaultTitle: "Nokta Phones", defaultDescription: "", allowIndexing: true },
    general: { maintenanceMode: false, maintenanceMessage: "", signupEnabled: true },
  },
  currency: { code: "BDT", symbol: "৳", decimals: 0 },
  title: "Nokta Phones",
};

beforeAll(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = ((query: string) => ({
    matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined,
    addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  window.scrollTo = () => undefined;
  // A session call that never settles, which is exactly the window where the flash used to happen.
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => undefined)));
});

afterAll(() => {
  act(() => { root?.unmount(); });
  vi.unstubAllGlobals();
});

async function paintWithBoot(): Promise<void> {
  document.head.innerHTML = `<script type="application/json" id="voltra-brand">${JSON.stringify(brand)}</script>`;
  document.body.innerHTML = '<div id="root"></div>';
  host = document.getElementById("root") as HTMLDivElement;
  window.history.pushState({}, "", "/");
  vi.resetModules();
  const { App } = await import("../src/App") as { App: () => ReactNode };
  await act(async () => {
    root = createRoot(host);
    root.render(<App />);
  });
}

it("paints the saved name and logo before the session request answers", async () => {
  await paintWithBoot();
  const header = document.querySelector("header")!;
  expect(header.textContent).not.toContain("Voltra");
  const logo = header.querySelector<HTMLImageElement>('img[alt="Nokta Phones"]');
  expect(logo, "the saved logo replaces the built-in mark").toBeTruthy();
  expect(logo!.getAttribute("src")).toBe("/api/media/asset/med_logo");
  expect(header.querySelector('a[aria-label="Nokta Phones home"] svg')).toBeNull();
});

it("keeps the built-in mark when only a name was saved", async () => {
  const nameOnly = { ...brand, site: { ...brand.site, logo: null } };
  document.head.innerHTML = `<script type="application/json" id="voltra-brand">${JSON.stringify(nameOnly)}</script>`;
  document.body.innerHTML = '<div id="root"></div>';
  host = document.getElementById("root") as HTMLDivElement;
  vi.resetModules();
  const { App } = await import("../src/App") as { App: () => ReactNode };
  await act(async () => { root?.unmount(); root = createRoot(host); root.render(<App />); });
  const header = document.querySelector("header")!;
  expect(header.textContent).toContain("Nokta Phones");
  expect(header.querySelector("svg"), "the default logo is still allowed").toBeTruthy();
});

it("falls back to the shipped name only when no branding exists at all", async () => {
  document.head.innerHTML = "";
  document.body.innerHTML = '<div id="root"></div>';
  host = document.getElementById("root") as HTMLDivElement;
  vi.resetModules();
  const { App } = await import("../src/App") as { App: () => ReactNode };
  await act(async () => { root?.unmount(); root = createRoot(host); root.render(<App />); });
  expect(document.querySelector("header")!.textContent).toContain("Voltra");
});
