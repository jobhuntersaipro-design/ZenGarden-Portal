import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

type Db = Pick<Prisma.TransactionClient, "buyerPrice">;

/**
 * The one price rule (2026-12-24): a buyer pays their own price for a product
 * where one is set, and its list price otherwise.
 */
export const effectivePrice = (
  listPrice: Prisma.Decimal,
  own: Prisma.Decimal | undefined,
): Prisma.Decimal => own ?? listPrice;

/** This buyer's own prices for these products, by product id. */
export async function buyerPriceMap(
  buyerId: string,
  productIds: readonly string[],
  db: Db = prisma,
): Promise<Map<string, Prisma.Decimal>> {
  if (productIds.length === 0) return new Map();
  const rows = await db.buyerPrice.findMany({
    where: { buyerId, productId: { in: [...new Set(productIds)] } },
    select: { productId: true, price: true },
  });
  return new Map(rows.map((row) => [row.productId, row.price]));
}

/**
 * Rows with `listPrice` replaced by what this buyer pays. Every shop read
 * goes through this right after its query, so sorting, grouping, the card,
 * the cart and the price saved at checkout all see the same figure.
 */
export async function withBuyerPrices<T extends { id: string; listPrice: Prisma.Decimal }>(
  buyerId: string,
  rows: T[],
  db: Db = prisma,
): Promise<T[]> {
  const own = await buyerPriceMap(buyerId, rows.map((row) => row.id), db);
  return rows.map((row) => ({ ...row, listPrice: effectivePrice(row.listPrice, own.get(row.id)) }));
}

/** The same for cart lines, whose product sits under `product` and whose id is `productId`. */
export async function linesWithBuyerPrices<
  T extends { productId: string; product: { listPrice: Prisma.Decimal } },
>(buyerId: string, lines: T[], db: Db = prisma): Promise<T[]> {
  const own = await buyerPriceMap(buyerId, lines.map((line) => line.productId), db);
  return lines.map((line) => ({
    ...line,
    product: { ...line.product, listPrice: effectivePrice(line.product.listPrice, own.get(line.productId)) },
  }));
}
