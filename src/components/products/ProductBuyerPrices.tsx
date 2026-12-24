"use client";

import { BuyerPriceField } from "@/components/admin/BuyerPriceField";
import { formatMYR } from "@/lib/money";

export type ProductBuyerPriceRow = {
  buyerId: string;
  buyerName: string;
  /** Their own price, or null when they pay the list price. */
  ownPrice: string | null;
};

/** Each buyer's own price for this product, one row a buyer. Super admin only. */
export function ProductBuyerPrices({
  productId,
  market,
  listPrice,
  rows,
}: {
  productId: string;
  market: string | null;
  listPrice: string;
  rows: ProductBuyerPriceRow[];
}) {
  return (
    <section className="rounded-lg border border-hairline bg-canvas p-lg">
      <h2 className="text-heading-sm font-[650] text-ink">Buyer prices</h2>
      <p className="mt-xxs text-body-sm text-ink-tertiary">
        {!market
          ? "Give this product a market first. Buyers in that market are listed here."
          : rows.length === 0
            ? `No buyer is in the market ${market} yet.`
            : `Buyers in ${market}. Leave a price blank and they pay the list price, ${formatMYR(listPrice)}.`}
      </p>
      {rows.length > 0 ? (
        <ul className="mt-md flex flex-col divide-y divide-hairline border-t border-hairline">
          {rows.map((row) => (
            <BuyerPriceField
              key={row.buyerId}
              buyerId={row.buyerId}
              productId={productId}
              ownPrice={row.ownPrice}
              name={row.buyerName}
              inputLabel={`${row.buyerName}, price in RM`}
              savedMessage={(price) =>
                price
                  ? `${row.buyerName} now pays ${formatMYR(price)}`
                  : `${row.buyerName} back to the list price`
              }
            />
          ))}
        </ul>
      ) : null}
    </section>
  );
}
