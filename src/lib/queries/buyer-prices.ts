import { prisma } from "@/lib/prisma";
import { buyerPriceMap, effectivePrice } from "@/lib/buyer-prices";
import { shopVisible } from "@/lib/shop-market";
import type { BuyerPriceRow } from "@/lib/buyer-price-rows";
import type { ProductBuyerPriceRow } from "@/components/products/ProductBuyerPrices";

/** Every active product in the buyer's market, with their own price beside the list price. */
export async function listBuyerPriceRows(
  buyerId: string,
  market: string | null,
): Promise<BuyerPriceRow[]> {
  if (!market) return [];
  const products = await prisma.product.findMany({
    where: { market, active: true },
    orderBy: { name: "asc" },
    select: {
      id: true,
      sku: true,
      name: true,
      brand: true,
      category: true,
      listPrice: true,
      needsReview: true,
      buyerPrices: { where: { buyerId }, select: { price: true } },
    },
  });
  return products.map((product) => ({
    productId: product.id,
    sku: product.sku,
    name: product.name,
    brand: product.brand,
    category: product.category,
    listPrice: product.listPrice.toFixed(2),
    ownPrice: product.buyerPrices[0]?.price.toFixed(2) ?? null,
    hidden: product.needsReview || product.listPrice.lessThanOrEqualTo(0),
  }));
}

/** Every buyer in the product's market, with their own price for it. */
export async function listProductBuyerPrices(
  productId: string,
  market: string | null,
): Promise<ProductBuyerPriceRow[]> {
  if (!market) return [];
  const buyers = await prisma.buyer.findMany({
    where: { market },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      prices: { where: { productId }, select: { price: true } },
    },
  });
  return buyers.map((buyer) => ({
    buyerId: buyer.id,
    buyerName: buyer.name,
    ownPrice: buyer.prices[0]?.price.toFixed(2) ?? null,
  }));
}

export type ViewAsRow = {
  id: string;
  sku: string;
  name: string;
  category: string;
  /** What this buyer pays, the figure their shop shows. */
  price: string;
  /** True when that is their own price rather than the list price. */
  own: boolean;
};

/**
 * What the buyer's shop offers and at what price: the shop's own visibility
 * predicate and the shop's own price rule, so this cannot drift from it.
 */
export async function listViewAsRows(buyerId: string, market: string): Promise<ViewAsRow[]> {
  const found = await prisma.product.findMany({
    where: shopVisible(market),
    orderBy: [{ category: "asc" }, { name: "asc" }],
    select: { id: true, sku: true, name: true, category: true, listPrice: true },
  });
  const own = await buyerPriceMap(buyerId, found.map((row) => row.id));
  return found.map((row) => ({
    id: row.id,
    sku: row.sku,
    name: row.name,
    category: row.category,
    price: effectivePrice(row.listPrice, own.get(row.id)).toFixed(2),
    own: own.has(row.id),
  }));
}
