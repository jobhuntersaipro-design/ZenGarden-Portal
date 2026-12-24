"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { setBuyerOwnPoNumber } from "@/actions/buyer-prices";
import { BuyerPriceField } from "@/components/admin/BuyerPriceField";
import { Switch } from "@/components/ui/switch";
import { formatMYR } from "@/lib/money";
import { toast } from "@/lib/toast";

export type BuyerPriceRow = {
  productId: string;
  sku: string;
  name: string;
  listPrice: string;
  /** Their own price, or null when they pay the list price. */
  ownPrice: string | null;
  /** True when the shop would not show it (needs review, or no list price). */
  hidden: boolean;
};

/**
 * The super admin's shop controls for one buyer (2026-12-24): whether checkout
 * asks for their own PO number, their own price per product, and a way to see
 * the shop as they do.
 */
export function BuyerShopSettings({
  buyerId,
  market,
  ownPoNumber,
  rows,
}: {
  buyerId: string;
  market: string | null;
  ownPoNumber: boolean;
  rows: BuyerPriceRow[];
}) {
  const [poOn, setPoOn] = useState(ownPoNumber);
  const [pending, startTransition] = useTransition();

  const togglePo = (next: boolean) => {
    setPoOn(next);
    startTransition(async () => {
      const result = await setBuyerOwnPoNumber(buyerId, next);
      if (!result.success) {
        setPoOn(!next);
        toast.error(result.error);
        return;
      }
      toast.success(next ? "Checkout asks for their PO number" : "Checkout no longer asks for a PO number");
    });
  };

  return (
    <section className="rounded-lg border border-hairline bg-canvas p-lg">
      <div className="mb-md flex flex-wrap items-start justify-between gap-md">
        <p className="font-mono text-eyebrow text-ink-tertiary">Shop</p>
        <Link
          href={`/admin/buyers/${buyerId}/view-as`}
          className="inline-flex min-h-control-md items-center rounded-xxs text-body-sm text-brand-link underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:min-h-0"
        >
          View as buyer ›
        </Link>
      </div>

      <label className="flex min-h-control-md items-start gap-sm sm:min-h-0">
        <Switch
          checked={poOn}
          disabled={pending}
          onCheckedChange={(value) => togglePo(value === true)}
          className="mt-xxs shrink-0"
        />
        <span className="min-w-0">
          <span className="block text-body-md text-ink">
            Buyer enters their own PO number
          </span>
          <span className="block text-caption text-ink-tertiary">
            {poOn
              ? "Checkout asks for it, and the order can't be sent without it."
              : "Checkout doesn't ask. Their orders have no PO number and go by the Order ID."}
          </span>
        </span>
      </label>

      <h2 className="mt-lg text-heading-sm font-[650] text-ink">Prices</h2>
      <p className="mt-xxs text-body-sm text-ink-tertiary">
        {market
          ? `Products in ${market}. Leave a price blank and they pay the list price. Only this buyer sees their own price.`
          : "Give this buyer a market first. Their prices are set on the products in it."}
      </p>

      {market && rows.length === 0 ? (
        <p className="mt-md text-caption text-ink-tertiary">
          No products carry the market {market} yet.
        </p>
      ) : null}

      {rows.length > 0 ? (
        <ul className="mt-md flex flex-col divide-y divide-hairline border-y border-hairline">
          {rows.map((row) => (
            <BuyerPriceField
              key={row.productId}
              buyerId={buyerId}
              productId={row.productId}
              ownPrice={row.ownPrice}
              name={row.name}
              caption={
                <span className="font-mono">
                  <span className="break-all">{row.sku}</span>{" "}
                  <span className="whitespace-nowrap">· list {formatMYR(row.listPrice)}</span>
                  {row.hidden ? <span className="whitespace-nowrap"> · not in the shop</span> : null}
                </span>
              }
              inputLabel={`${row.name}, this buyer's price in RM`}
              savedMessage={(price) =>
                price
                  ? `${row.sku} now ${formatMYR(price)} for this buyer`
                  : `${row.sku} back to the list price`
              }
            />
          ))}
        </ul>
      ) : null}
    </section>
  );
}
