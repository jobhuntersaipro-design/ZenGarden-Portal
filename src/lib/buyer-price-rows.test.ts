import { describe, expect, it } from "vitest";
import {
  filterPriceRows,
  LIST_PRICE,
  OWN_PRICE,
  type BuyerPriceRow,
} from "@/lib/buyer-price-rows";

const row = (over: Partial<BuyerPriceRow>): BuyerPriceRow => ({
  productId: "p",
  sku: "SKU",
  name: "Name",
  brand: null,
  category: "Hand wash",
  listPrice: "10.00",
  ownPrice: null,
  hidden: false,
  ...over,
});

const rows = [
  row({ productId: "a", sku: "NOKO-LV", name: "NOKO HANDWASH LAVENDER", brand: "NOKO", ownPrice: "8.50" }),
  row({ productId: "b", sku: "NOKO-SK", name: "NOKO HANDWASH SAKURA", brand: "NOKO" }),
  row({ productId: "c", sku: "BEL-LV", name: "BELLOVIA SHAMPOO LAVENDER", brand: "BELLOVIA", category: "Hair" }),
];
const ids = (...args: Parameters<typeof filterPriceRows>) =>
  filterPriceRows(...args).map((found) => found.productId);

describe("filterPriceRows", () => {
  it("shows everything with nothing asked", () => {
    expect(ids(rows, "  ", {})).toEqual(["a", "b", "c"]);
  });
  it("matches every word, in any order, across name and SKU", () => {
    expect(ids(rows, "lavender noko", {})).toEqual(["a"]);
    expect(ids(rows, "bel-lv", {})).toEqual(["c"]);
  });
  it("narrows by brand, category and which price is paid, together", () => {
    expect(ids(rows, "", { brand: "NOKO" })).toEqual(["a", "b"]);
    expect(ids(rows, "", { category: "Hair" })).toEqual(["c"]);
    expect(ids(rows, "", { price: OWN_PRICE })).toEqual(["a"]);
    expect(ids(rows, "", { price: LIST_PRICE, brand: "NOKO" })).toEqual(["b"]);
  });
});
