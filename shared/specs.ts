import type { SpecField } from "./domain";

/**
 * The specification fields each category understands. These are defaults: administrators can
 * rename them, reorder them, hide them or add their own in Catalog, Specifications. Products
 * store answers keyed by `key`, so a field can be relabelled without touching any product.
 */
export const SPEC_CATALOG: Record<string, SpecField[]> = {
  smartphones: [
    { key: "display_size", label: "Display size", type: "text", unit: "inch", group: "Display", required: true },
    { key: "display_type", label: "Display technology", type: "text", group: "Display", help: "For example OLED, AMOLED, IPS LCD." },
    { key: "resolution", label: "Resolution", type: "text", group: "Display", help: "For example 2400 × 1080." },
    { key: "refresh_rate", label: "Refresh rate", type: "select", options: ["60 Hz", "90 Hz", "120 Hz", "144 Hz", "165 Hz"], group: "Display" },
    { key: "processor", label: "Processor", type: "text", group: "Performance", required: true },
    { key: "ram", label: "RAM", type: "select", options: ["3 GB", "4 GB", "6 GB", "8 GB", "12 GB", "16 GB", "18 GB"], group: "Performance", filterable: true },
    { key: "storage", label: "Storage", type: "select", options: ["32 GB", "64 GB", "128 GB", "256 GB", "512 GB", "1 TB"], group: "Performance", filterable: true },
    { key: "battery_capacity", label: "Battery capacity", type: "text", unit: "mAh", group: "Power" },
    { key: "charging", label: "Charging", type: "text", group: "Power", help: "For example 45W wired, 15W wireless." },
    { key: "rear_camera", label: "Rear camera", type: "text", group: "Camera" },
    { key: "front_camera", label: "Front camera", type: "text", group: "Camera" },
    { key: "operating_system", label: "Operating system", type: "select", options: ["Android", "iOS", "HarmonyOS", "Other"], group: "Software", filterable: true },
    { key: "network", label: "Network", type: "select", options: ["5G", "4G LTE", "3G"], group: "Connectivity", filterable: true },
    { key: "sim", label: "SIM", type: "select", options: ["Dual SIM", "Single SIM", "Dual SIM + eSIM", "eSIM only"], group: "Connectivity" },
    { key: "release_year", label: "Release year", type: "number", group: "About" },
    { key: "battery_health", label: "Battery health", type: "number", unit: "%", group: "Used condition", usedOnly: true, help: "Measured health of the battery on this used device." },
  ],
  laptops: [
    { key: "processor", label: "Processor", type: "text", group: "Performance", required: true },
    { key: "ram", label: "RAM", type: "select", options: ["4 GB", "8 GB", "12 GB", "16 GB", "24 GB", "32 GB", "64 GB"], group: "Performance", filterable: true },
    { key: "storage", label: "Storage", type: "select", options: ["128 GB SSD", "256 GB SSD", "512 GB SSD", "1 TB SSD", "2 TB SSD", "1 TB HDD", "2 TB HDD"], group: "Performance", filterable: true },
    { key: "graphics", label: "Graphics", type: "text", group: "Performance", help: "Integrated or dedicated, with the model." },
    { key: "display_size", label: "Display size", type: "text", unit: "inch", group: "Display" },
    { key: "resolution", label: "Resolution", type: "text", group: "Display" },
    { key: "display_type", label: "Display type", type: "text", group: "Display", help: "For example IPS, OLED, touch." },
    { key: "keyboard_layout", label: "Keyboard layout", type: "select", options: ["Backlit, English", "Backlit, Bangla + English", "English", "Bangla + English"], group: "Build" },
    { key: "operating_system", label: "Operating system", type: "select", options: ["Windows 11", "Windows 10", "macOS", "Linux", "ChromeOS", "No operating system"], group: "Software", filterable: true },
    { key: "weight", label: "Weight", type: "number", unit: "kg", group: "Build" },
    { key: "ports", label: "Ports", type: "text", group: "Connectivity" },
    { key: "battery_health", label: "Battery health", type: "number", unit: "%", group: "Used condition", usedOnly: true },
  ],
  gadgets: [
    { key: "gadget_type", label: "Gadget type", type: "select", options: ["Smartwatch", "Tablet", "Earbuds", "Headphones", "Speaker", "Gaming accessory", "Portable electronics", "Other"], group: "About", filterable: true, required: true },
    { key: "connectivity", label: "Connectivity", type: "select", options: ["Bluetooth", "Wi-Fi", "USB-C", "Bluetooth + Wi-Fi", "Wired", "Other"], group: "Connectivity", filterable: true },
    { key: "battery_life", label: "Battery life", type: "text", group: "Power" },
    { key: "compatibility", label: "Compatibility", type: "text", group: "About", help: "Phones, tablets or consoles it works with." },
    { key: "features", label: "Key features", type: "text", group: "About" },
    { key: "battery_health", label: "Battery health", type: "number", unit: "%", group: "Used condition", usedOnly: true },
  ],
  "phone-accessories": [
    { key: "accessory_type", label: "Accessory type", type: "select", options: ["Charger", "Cable", "Cover", "Screen protector", "Power bank", "Earphone", "Phone mount", "Other"], group: "About", filterable: true, required: true },
    { key: "compatibility", label: "Compatible with", type: "text", group: "About", help: "Phone models or ranges it fits." },
    { key: "connector", label: "Connector", type: "select", options: ["USB-C", "Lightning", "Micro USB", "Wireless", "3.5 mm"], group: "Connectivity", filterable: true },
    { key: "output", label: "Power output", type: "text", group: "Power", help: "For example 25W PD, 10,000 mAh." },
    { key: "length", label: "Length", type: "text", group: "Build" },
    { key: "material", label: "Material", type: "text", group: "Build" },
  ],
  "laptop-accessories": [
    { key: "accessory_type", label: "Accessory type", type: "select", options: ["Charger", "Keyboard", "Mouse", "Laptop stand", "Cooling pad", "Hub & adapter", "Storage device", "Other"], group: "About", filterable: true, required: true },
    { key: "compatibility", label: "Compatible with", type: "text", group: "About", help: "Laptop sizes, models or ports it fits." },
    { key: "connector", label: "Connector", type: "select", options: ["USB-C", "USB-A", "Bluetooth", "2.4 GHz wireless", "HDMI", "Other"], group: "Connectivity", filterable: true },
    { key: "capacity", label: "Capacity or size", type: "text", group: "About", help: "For example 1 TB, 15.6 inch, 65W." },
    { key: "features", label: "Key features", type: "text", group: "About" },
  ],
};

export const specsFor = (categorySlug: string): SpecField[] => SPEC_CATALOG[categorySlug] ?? [];

/** A category's stored overrides: label, position, enabled and any fields an administrator added. */
export interface SpecOverride {
  key: string;
  label: string;
  type: "text" | "number" | "select" | "boolean";
  unit: string;
  options: string[];
  group: string;
  position: number;
  isEnabled: boolean;
  isFilterable: boolean;
  isUsedOnly: boolean;
  isCustom: boolean;
  help: string;
}

/** Defaults merged with the administrator's overrides, in their chosen order. */
export function resolveSpecs(categorySlug: string, overrides: SpecOverride[]): SpecOverride[] {
  const byKey = new Map(overrides.map((o) => [o.key, o]));
  const defaults: SpecOverride[] = specsFor(categorySlug).map((f, i) => ({
    key: f.key, label: f.label, type: f.type, unit: f.unit ?? "", options: f.options ?? [], group: f.group ?? "",
    position: byKey.get(f.key)?.position ?? (i + 1) * 10, isEnabled: byKey.get(f.key)?.isEnabled ?? true,
    isFilterable: f.filterable ?? false, isUsedOnly: f.usedOnly ?? false, isCustom: false,
    help: f.help ?? "", ...(byKey.has(f.key) ? { label: byKey.get(f.key)!.label || f.label, group: byKey.get(f.key)!.group || f.group || "", unit: byKey.get(f.key)!.unit || f.unit || "" } : {}),
  }));
  const catalogueKeys = new Set(specsFor(categorySlug).map((f) => f.key));
  // Stored rows that the catalogue does not know about are the administrator's own fields. The
  // `isCustom` flag is kept for display, but never used to decide whether a field survives.
  const custom = overrides.filter((o) => !catalogueKeys.has(o.key));
  const merged = [...defaults.map((d) => ({ ...d, ...pickStored(byKey.get(d.key)), ...(byKey.get(d.key)?.isEnabled === false ? { isEnabled: false } : {}) })), ...custom];
  return merged.filter((f) => f.isEnabled !== false && f.label).sort((a, b) => a.position - b.position || a.label.localeCompare(b.label));
}

/**
 * The full list for the category editor: defaults, stored overrides and custom fields, including
 * fields that are switched off — otherwise a hidden field could never be turned back on.
 */
export function resolveSpecsForAdmin(categorySlug: string, overrides: SpecOverride[]): SpecOverride[] {
  const byKey = new Map(overrides.map((o) => [o.key, o]));
  const defaults: SpecOverride[] = specsFor(categorySlug).map((f, i) => ({
    key: f.key, label: f.label, type: f.type, unit: f.unit ?? "", options: f.options ?? [], group: f.group ?? "",
    position: byKey.get(f.key)?.position ?? (i + 1) * 10, isEnabled: byKey.get(f.key)?.isEnabled ?? true,
    isFilterable: f.filterable ?? false, isUsedOnly: f.usedOnly ?? false, isCustom: false,
    help: f.help ?? "",
  })).map((field) => {
    const stored = byKey.get(field.key);
    if (!stored) return field;
    return {
      ...field, label: stored.label || field.label, unit: stored.unit || field.unit, group: stored.group || field.group,
      type: stored.type || field.type, options: stored.options?.length ? stored.options : field.options,
      position: stored.position, isEnabled: stored.isEnabled, isFilterable: stored.isFilterable,
      isUsedOnly: stored.isUsedOnly, help: stored.help ?? field.help,
    };
  });
  const catalogue = new Set(specsFor(categorySlug).map((f) => f.key));
  const custom = overrides.filter((o) => !catalogue.has(o.key)).map((o) => ({ ...o, isCustom: true }));
  return [...defaults, ...custom].sort((a, b) => a.position - b.position || a.label.localeCompare(b.label));
}

const pickStored = (stored: SpecOverride | undefined): Partial<SpecOverride> =>
  stored ? { position: stored.position, isFilterable: stored.isFilterable, isUsedOnly: stored.isUsedOnly, help: stored.help, options: stored.options?.length ? stored.options : undefined } : {};

/** Specs that apply to this product: used-only fields are hidden for new stock. */
export const specsForCondition = (specs: SpecOverride[], condition: "new" | "used"): SpecOverride[] =>
  specs.filter((s) => condition === "used" || !s.isUsedOnly);

export const SPEC_FILTER_LIMIT = 8;
