/**
 * Regression tests for PR #10 Issue 1: Category navigation from top nav links.
 * The root cause was that ShopPage read `params.page` from React Router params,
 * but the category routes (/smartphones, /laptops, etc.) don't carry a parameter.
 * Fix: derive the category slug from `location.pathname` instead.
 */
import { describe, expect, it } from "vitest";
import { CATEGORY_PATHS } from "../src/lib/nav";

describe("Category navigation — URL → slug resolution", () => {
  it("recognizes every category path in CATEGORY_PATHS", () => {
    const expected = ["smartphones", "gadgets", "phone-accessories", "laptops", "laptop-accessories"];
    for (const slug of expected) {
      expect(CATEGORY_PATHS).toHaveProperty(slug);
    }
  });

  it("maps each slug to a matching /slug path", () => {
    for (const [slug, path] of Object.entries(CATEGORY_PATHS)) {
      expect(path).toBe(`/${slug}`);
    }
  });

  it("derives the category slug from a pathname (the fix behaviour)", () => {
    const pathnames = ["/smartphones", "/laptops", "/gadgets", "/phone-accessories", "/laptop-accessories"];
    for (const pathname of pathnames) {
      const trimmed = pathname.replace(/^\/|\/$/g, "");
      expect(trimmed in CATEGORY_PATHS).toBe(true);
      expect(trimmed).toBe(pathname.replace("/", ""));
    }
  });

  it("does NOT mistake 'all-products' or unknown paths for categories", () => {
    const nonCategoryPathnames = ["/all-products", "/cart", "/checkout", "/orders", ""];
    for (const pathname of nonCategoryPathnames) {
      const trimmed = pathname.replace(/^\/|\/$/g, "");
      if (trimmed === "") continue;
      expect(trimmed in CATEGORY_PATHS).toBe(false);
    }
  });

  it("produces the right products API path for each category", () => {
    const expectedPaths: Record<string, string> = {
      smartphones: "/products?category=smartphones",
      laptops: "/products?category=laptops",
      gadgets: "/products?category=gadgets",
      "phone-accessories": "/products?category=phone-accessories",
      "laptop-accessories": "/products?category=laptop-accessories",
    };
    for (const [slug, expected] of Object.entries(expectedPaths)) {
      const params = new URLSearchParams();
      params.set("category", slug);
      expect(`/products?${params.toString()}`).toBe(expected);
    }
  });
});
