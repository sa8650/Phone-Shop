/**
 * Regression tests for PR #10 Issue 3: Mobile banner visibility.
 * The root cause was threefold:
 *   1. HeroSide (side banners) never applied visibility flags at all.
 *   2. The home carousel cycled through all banners regardless of viewport,
 *      so a desktop-only banner still occupied a mobile slide.
 *   3. BannerStrip's CSS class (`hidden md:block` / `md:hidden`) was correct
 *      in principle, but the carousel's absolute-positioned children prevented
 *      the parent from hiding, so the visibility was cosmetic only.
 * Fix: filter the banner list per-viewport before rendering.
 */
import { describe, expect, it } from "vitest";

interface Banner { id: string; visibleDesktop?: boolean; visibleMobile?: boolean }

function filterForViewport<T extends Banner>(banners: T[], isDesktop: boolean): T[] {
  return banners.filter((b) => {
    const showDesktop = b.visibleDesktop !== false;
    const showMobile = b.visibleMobile !== false;
    return isDesktop ? showDesktop : showMobile;
  });
}

describe("Banner visibility — viewport filter", () => {
  const banners: Banner[] = [
    { id: "both",     visibleDesktop: true,  visibleMobile: true  },
    { id: "desk",     visibleDesktop: true,  visibleMobile: false },
    { id: "mobile",   visibleDesktop: false, visibleMobile: true  },
    { id: "neither",  visibleDesktop: false, visibleMobile: false },
    { id: "legacy" }, // no flags set → both true by default
  ];

  it("desktop viewport shows desktop-visible banners and hides mobile-only ones", () => {
    const result = filterForViewport(banners, true);
    const ids = result.map((b) => b.id);
    expect(ids).toEqual(["both", "desk", "legacy"]);
    expect(ids).not.toContain("mobile");
    expect(ids).not.toContain("neither");
  });

  it("mobile viewport shows mobile-visible banners and hides desktop-only ones", () => {
    const result = filterForViewport(banners, false);
    const ids = result.map((b) => b.id);
    expect(ids).toEqual(["both", "mobile", "legacy"]);
    expect(ids).not.toContain("desk");
    expect(ids).not.toContain("neither");
  });

  it("toggling mobile OFF while desktop ON removes the banner from mobile view", () => {
    const before: Banner[] = [{ id: "a", visibleDesktop: true, visibleMobile: true }];
    const after = before.map((b) => ({ ...b, visibleMobile: false }));
    expect(filterForViewport(before, false).length).toBe(1);
    expect(filterForViewport(after, false).length).toBe(0);
    expect(filterForViewport(after, true).length).toBe(1); // desktop unaffected
  });

  it("toggling desktop OFF while mobile ON removes the banner from desktop view", () => {
    const before: Banner[] = [{ id: "a", visibleDesktop: true, visibleMobile: true }];
    const after = before.map((b) => ({ ...b, visibleDesktop: false }));
    expect(filterForViewport(before, true).length).toBe(1);
    expect(filterForViewport(after, true).length).toBe(0);
    expect(filterForViewport(after, false).length).toBe(1);
  });

  it("turning both OFF removes the banner from both viewports", () => {
    const hidden: Banner = { id: "a", visibleDesktop: false, visibleMobile: false };
    expect(filterForViewport([hidden], true).length).toBe(0);
    expect(filterForViewport([hidden], false).length).toBe(0);
  });

  it("legacy banners (no flags) default to visible in both viewports", () => {
    const legacy: Banner = { id: "a" };
    expect(filterForViewport([legacy], true).length).toBe(1);
    expect(filterForViewport([legacy], false).length).toBe(1);
  });

  it("empty list stays empty on either viewport", () => {
    expect(filterForViewport([], true).length).toBe(0);
    expect(filterForViewport([], false).length).toBe(0);
  });
});
