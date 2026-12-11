import { describe, expect, it } from "vitest";
import { familyCodeSchema, FAMILY_CODE_MAX, SKU_MAX } from "./product-families";
import { productSchema, skuSchema } from "@/lib/validation/products";

const valid = {
  name: "Granite stepping stone 40cm",
  sku: "STN-GRA-040",
  category: "Shower cream & gel" as const,
  unit: "carton",
  listPrice: "42.50",
  brand: "ZEN GARDEN",
  variant: "Goat's Milk",
  packSize: 6,
  cartonsPerPallet: 60,
  cartonLengthCm: null,
  cartonWidthCm: null,
  cartonHeightCm: null,
  grossWeightKg: null,
  stockCartons: null,
  market: "Malaysia",
  description: "Flamed finish.",
  active: true,
  familyId: null,
  newFamily: null,
};

describe("skuSchema", () => {
  it("accepts capitals, digits and dashes", () => {
    expect(skuSchema.safeParse("STN-GRA-040").success).toBe(true);
    expect(skuSchema.safeParse("ABC123").success).toBe(true);
  });

  it("accepts the codes real purchase orders actually print", () => {
    // All three exist in production, created from customer documents. Before
    // 2026-09-09 the schema refused them, so those products could not be saved
    // from the edit drawer at all.
    for (const real of ["ZEN/SC/2100/CARROT", "ZENSC-R.JELLY2LT", "KE218441 68216"]) {
      expect(skuSchema.safeParse(real).success, real).toBe(true);
    }
  });

  it("normalises case and whitespace, so one code cannot enter twice", () => {
    expect(skuSchema.parse("  stn-gra-040 ")).toBe("STN-GRA-040");
    expect(skuSchema.parse("KE218441   68216")).toBe("KE218441 68216");
  });

  it("still refuses an empty code, or one that is only separators", () => {
    for (const bad of ["", "   ", "-", "/", "-ABC", "ABC-", " . "]) {
      expect(skuSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });

  it("refuses an empty SKU", () => {
    expect(skuSchema.safeParse("").success).toBe(false);
  });
});

describe("productSchema", () => {
  it("accepts a complete product", () => {
    expect(productSchema.safeParse(valid).success).toBe(true);
  });

  it("accepts a category outside the seeded list", () => {
    // A closed enum until Phase 27. It is a growing label now: a super admin
    // types a kind of product the seed list never had and it saves.
    const parsed = productSchema.safeParse({ ...valid, category: "Pet care" });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.category).toBe("Pet care");
  });

  it("trims a category and refuses a blank one", () => {
    const parsed = productSchema.safeParse({ ...valid, category: "  Bleach  " });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.category).toBe("Bleach");

    // Blank, or nothing but spaces: every product is some kind of thing, and
    // the share charts group by this.
    for (const bad of ["", "   "]) {
      expect(productSchema.safeParse({ ...valid, category: bad }).success).toBe(
        false,
      );
    }
    expect(
      productSchema.safeParse({ ...valid, category: "x".repeat(57) }).success,
    ).toBe(false);
  });

  /**
   * Stock differs from every other count on this schema in taking zero:
   * somebody looked at the shelf and there was none. Blank still means
   * nobody has looked, which is why it stays null rather than becoming 0.
   */
  it("takes a stock count of zero, and blank stays null", () => {
    const counted = productSchema.parse({ ...valid, stockCartons: "0" });
    expect(counted.stockCartons).toBe(0);

    for (const blank of ["", null]) {
      expect(productSchema.parse({ ...valid, stockCartons: blank }).stockCartons).toBeNull();
    }

    // As typed, from a text field, and as a number from anything else.
    expect(productSchema.parse({ ...valid, stockCartons: " 240 " }).stockCartons).toBe(240);
    expect(productSchema.parse({ ...valid, stockCartons: 240 }).stockCartons).toBe(240);
  });

  it("refuses a negative or fractional stock count", () => {
    for (const bad of ["-1", "12.5", "lots"]) {
      const parsed = productSchema.safeParse({ ...valid, stockCartons: bad });
      expect(parsed.success).toBe(false);
    }
  });

  it("refuses a list price of zero or below", () => {
    expect(productSchema.safeParse({ ...valid, listPrice: "0" }).success).toBe(false);
    expect(productSchema.safeParse({ ...valid, listPrice: "-5" }).success).toBe(false);
  });

  it("refuses a list price that is not a number", () => {
    expect(productSchema.safeParse({ ...valid, listPrice: "RM 42.50" }).success).toBe(
      false,
    );
  });

  it("accepts a fractional price", () => {
    expect(productSchema.safeParse({ ...valid, listPrice: "0.05" }).success).toBe(true);
  });

  it("turns a blank description into null rather than an empty string", () => {
    const parsed = productSchema.parse({ ...valid, description: "   " });
    expect(parsed.description).toBeNull();
  });

  it("requires a unit", () => {
    expect(productSchema.safeParse({ ...valid, unit: "" }).success).toBe(false);
  });

  it("accepts a product with no market", () => {
    // Nullable, never optional: the key is always sent, so a call site that
    // forgets the field fails to typecheck instead of silently clearing it.
    const parsed = productSchema.parse({ ...valid, market: null });
    expect(parsed.market).toBeNull();
  });

  it("turns a blank market into null rather than an empty string", () => {
    // Otherwise listMarkets() offers "" as a market anyone can pick.
    expect(productSchema.parse({ ...valid, market: "   " }).market).toBeNull();
  });

  it("trims a market, so the same market cannot enter the list twice", () => {
    expect(productSchema.parse({ ...valid, market: " Malaysia " }).market).toBe(
      "Malaysia",
    );
  });

  it("trims brand and variant to null the way market is, so no picker offers a blank", () => {
    const parsed = productSchema.parse({ ...valid, brand: "  ", variant: " Lavender " });
    expect(parsed.brand).toBeNull();
    expect(parsed.variant).toBe("Lavender");
  });

  it("accepts a product with no brand, variant or pack size", () => {
    const parsed = productSchema.parse({
      ...valid,
      brand: null,
      variant: null,
      packSize: null,
    });
    expect(parsed.packSize).toBeNull();
  });

  it("takes cartons per pallet as typed, and refuses a fraction", () => {
    const parsed = productSchema.safeParse({ ...valid, cartonsPerPallet: "60" });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.cartonsPerPallet).toBe(60);

    // Half a carton does not go on a pallet; that is a typo, like "1.5 per
    // carton" is for pack size.
    const bad = productSchema.safeParse({ ...valid, cartonsPerPallet: "60.5" });
    expect(bad.success).toBe(false);
    if (!bad.success) {
      expect(bad.error.issues[0]?.message).toBe(
        "Cartons per pallet must be a whole number above zero",
      );
    }

    // Left blank, it is simply unknown.
    const blank = productSchema.safeParse({ ...valid, cartonsPerPallet: "" });
    expect(blank.success).toBe(true);
    if (blank.success) expect(blank.data.cartonsPerPallet).toBeNull();
  });

  it("takes carton sizes as decimals, refuses negatives and text, and drops a sent CBM", () => {
    const parsed = productSchema.safeParse({
      ...valid,
      cartonLengthCm: "23.5",
      cartonWidthCm: "20",
      cartonHeightCm: "25.4",
      grossWeightKg: "14.16",
      cbm: "9.9",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.cartonLengthCm).toBe(23.5);
      expect(parsed.data.grossWeightKg).toBe(14.16);
      expect("cbm" in parsed.data).toBe(false);
    }
    for (const bad of ["-2", "abc", "0", "1e3"]) {
      const result = productSchema.safeParse({ ...valid, cartonHeightCm: bad });
      expect(result.success).toBe(false);
    }
  });

  it("takes the pack size as typed, so a form field can feed it", () => {
    expect(productSchema.parse({ ...valid, packSize: "12" }).packSize).toBe(12);
    expect(productSchema.parse({ ...valid, packSize: "" }).packSize).toBeNull();
  });

  it("refuses a pack size that is not a whole number above zero", () => {
    for (const bad of ["0", "-6", "1.5", "six"]) {
      expect(productSchema.safeParse({ ...valid, packSize: bad }).success, bad).toBe(
        false,
      );
    }
  });

  it("refuses a market longer than any real country name", () => {
    expect(
      productSchema.safeParse({ ...valid, market: "x".repeat(57) }).success,
    ).toBe(false);
  });
});

describe("code length limits", () => {
  it("takes a 100-character family code and refuses 101", () => {
    expect(familyCodeSchema.safeParse("A".repeat(FAMILY_CODE_MAX)).success).toBe(true);
    expect(familyCodeSchema.safeParse("A".repeat(FAMILY_CODE_MAX + 1)).success).toBe(false);
  });

  it("leaves room for a variant and market after the longest family code", () => {
    const sku = `${"A".repeat(FAMILY_CODE_MAX)}-STRAWBERRY-VN`;
    expect(skuSchema.safeParse(sku).success).toBe(true);
    expect(skuSchema.safeParse("A".repeat(SKU_MAX + 1)).success).toBe(false);
  });
});
