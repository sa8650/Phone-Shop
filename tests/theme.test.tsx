// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { ThemeProvider, useTheme } from "../src/lib/theme";
import { ThemeChoices, ThemeMenu } from "../src/components/ThemeToggle";

let root: Root | null = null;
let host: HTMLDivElement;

function Probe() {
  const { preference, resolved } = useTheme();
  return <p data-testid="state">{`${preference}:${resolved}`}</p>;
}

beforeAll(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = ((query: string) => ({
    matches: false, media: query,
    addEventListener: () => undefined, removeEventListener: () => undefined,
    addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
  document.head.innerHTML = '<meta name="theme-color" content="#f7f7f4">';
  const style = document.createElement("style");
  style.textContent = ":root{--site-paper:#f7f7f4}";
  document.head.append(style);
  document.body.innerHTML = '<div id="root"></div>';
  host = document.getElementById("root") as HTMLDivElement;
});

afterEach(() => {
  act(() => { root?.unmount(); });
  root = null;
  vi.unstubAllGlobals();
});

async function mount(node: React.ReactNode): Promise<void> {
  await act(async () => { root = createRoot(host); root.render(<ThemeProvider>{node}</ThemeProvider>); });
}

const state = (): string => document.querySelector('[data-testid="state"]')?.textContent ?? "";
const buttons = (): HTMLButtonElement[] => [...document.querySelectorAll<HTMLButtonElement>('[role="radio"]')];

describe("theme styles", () => {
  const css = readFileSync(`${process.cwd()}/src/styles.css`, "utf8");

  it("defines a dark palette for every neutral surface", () => {
    const dark = /html\[data-theme="dark"\]\s*\{([\s\S]*?)\}/.exec(css)?.[1] ?? "";
    for (const token of ["--ink", "--canvas", "--card", "--line", "--muted", "--soft"]) {
      expect(dark, `dark theme defines ${token}`).toContain(`${token}:`);
    }
    expect(css).toContain("--inverse-bg");
    expect(css).toContain("--inverse-fg");
  });

  it("never paints a storefront surface with a literal white background", () => {
    const files = [
      ...readdirSync(`${process.cwd()}/src/pages`).filter((file) => file.endsWith(".tsx")).map((file) => `src/pages/${file}`),
      ...["src/components/ProductCard.tsx", "src/components/ui.tsx", "src/components/Chrome.tsx"],
    ];
    for (const file of files) {
      const source = readFileSync(`${process.cwd()}/${file}`, "utf8");
      expect(source, `${file} uses theme tokens`).not.toMatch(/bg-white(?!\/1[05]|\/5)/);
    }
  });
});

describe("theme preference", () => {
  it("starts from the system when nothing has been saved", async () => {
    await mount(<><ThemeChoices /><Probe /></>);
    expect(state()).toBe("system:light");
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("saves a dark choice and repaints immediately", async () => {
    await mount(<><ThemeChoices /><Probe /></>);
    const dark = buttons().find((button) => button.textContent?.includes("Dark"))!;
    await act(async () => { dark.click(); });
    expect(state()).toBe("dark:dark");
    expect(localStorage.getItem("voltra:theme")).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content).toBe("#0a0d12");
    expect(dark.getAttribute("aria-checked")).toBe("true");
  });

  it("remembers the choice after a reload", async () => {
    localStorage.setItem("voltra:theme", "dark");
    await mount(<Probe />);
    expect(state()).toBe("dark:dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("follows the operating system in system mode", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("dark"), media: query,
      addEventListener: () => undefined, removeEventListener: () => undefined,
      addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
    }));
    await mount(<Probe />);
    expect(state()).toBe("system:dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("offers all three choices in the desktop menu", async () => {
    await mount(<ThemeMenu />);
    const trigger = document.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;
    expect(trigger.getAttribute("aria-label")).toContain("system");
    await act(async () => { trigger.click(); });
    const items = [...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
    expect(items.map((item) => item.textContent?.trim())).toEqual(["Light", "Dark", "System"]);
    const light = items[0]!;
    await act(async () => { light.click(); });
    expect(localStorage.getItem("voltra:theme")).toBe("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.querySelector('[role="menu"]')).toBeNull();
  });
});
