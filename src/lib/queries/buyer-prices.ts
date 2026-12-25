import { prisma } from "@/lib/prisma";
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
