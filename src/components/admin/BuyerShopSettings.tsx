"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { setBuyerOwnPoNumber, setBuyerPrice } from "@/actions/buyer-prices";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
            <PriceRow key={row.productId} buyerId={buyerId} row={row} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function PriceRow({ buyerId, row }: { buyerId: string; row: BuyerPriceRow }) {
  const [saved, setSaved] = useState(row.ownPrice ?? "");
  const [value, setValue] = useState(saved);
  const [pending, startTransition] = useTransition();
  const dirty = value.trim() !== saved;
  const inputId = `price-${row.productId}`;

  const save = () => {
    if (!dirty || pending) return;
    startTransition(async () => {
      const result = await setBuyerPrice(buyerId, row.productId, value);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      const next = result.data ?? "";
      setSaved(next);
      setValue(next);
      toast.success(
        result.data
          ? `${row.sku} now ${formatMYR(result.data)} for this buyer`
          : `${row.sku} back to the list price`,
      );
    });
  };

  return (
    <li className="flex flex-col gap-xs py-sm sm:flex-row sm:items-center sm:gap-md">
      <label htmlFor={inputId} className="min-w-0 sm:flex-1">
        <span className="block break-words text-body-sm text-ink">{row.name}</span>
        <span className="block font-mono text-caption text-ink-tertiary">
          <span className="break-all">{row.sku}</span>{" "}
          <span className="whitespace-nowrap">· list {formatMYR(row.listPrice)}</span>
          {row.hidden ? <span className="whitespace-nowrap"> · not in the shop</span> : null}
        </span>
      </label>
      <form
        className="flex items-center gap-xs"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <Input
          id={inputId}
          inputMode="decimal"
          placeholder="List price"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          aria-label={`${row.name}, this buyer's price in RM`}
          className="w-32 tabular-nums"
        />
        <Button type="submit" variant="secondary" pending={pending} disabled={!dirty}>
          Save
        </Button>
      </form>
    </li>
  );
}
