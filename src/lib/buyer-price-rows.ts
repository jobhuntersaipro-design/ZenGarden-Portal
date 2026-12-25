export type BuyerPriceRow = {
  productId: string;
  sku: string;
  name: string;
  brand: string | null;
  category: string;
  listPrice: string;
  /** Their own price, or null when they pay the list price. */
  ownPrice: string | null;
  /** True when the shop would not show it (needs review, or no list price). */
  hidden: boolean;
};

export const OWN_PRICE = "Own price";
export const LIST_PRICE = "List price";

/** What the Prices list can be narrowed by; the keys are the filter menu's fields. */
export type PriceRowFilters = { brand?: string; category?: string; price?: string };

/** Every word typed has to be in the name or the SKU, in any order. */
export function filterPriceRows(
  rows: BuyerPriceRow[],
  query: string,
  { brand, category, price }: PriceRowFilters,
): BuyerPriceRow[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((row) => {
    const text = `${row.name} ${row.sku}`.toLowerCase();
    return (
      words.every((word) => text.includes(word)) &&
      (!brand || row.brand === brand) &&
      (!category || row.category === category) &&
      (!price || (row.ownPrice !== null) === (price === OWN_PRICE))
    );
  });
}
