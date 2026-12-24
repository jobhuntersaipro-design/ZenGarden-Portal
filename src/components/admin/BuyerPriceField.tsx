"use client";

import { useState, useTransition } from "react";
import { setBuyerPrice } from "@/actions/buyer-prices";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/lib/toast";

/**
 * One buyer's own price for one product, as a list row with its own Save. The
 * buyer page lists products and the product page lists buyers; both edit the
 * same figure through this row. Blank means the list price.
 */
export function BuyerPriceField({
  buyerId,
  productId,
  ownPrice,
  name,
  caption,
  inputLabel,
  savedMessage,
}: {
  buyerId: string;
  productId: string;
  ownPrice: string | null;
  name: string;
  caption?: React.ReactNode;
  inputLabel: string;
  savedMessage: (price: string | null) => string;
}) {
  const [saved, setSaved] = useState(ownPrice ?? "");
  const [value, setValue] = useState(saved);
  const [pending, startTransition] = useTransition();
  const dirty = value.trim() !== saved;
  const inputId = `price-${buyerId}-${productId}`;

  const save = () => {
    if (!dirty || pending) return;
    startTransition(async () => {
      const result = await setBuyerPrice(buyerId, productId, value);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      const next = result.data ?? "";
      setSaved(next);
      setValue(next);
      toast.success(savedMessage(result.data));
    });
  };

  return (
    <li className="flex flex-col gap-xs py-sm sm:flex-row sm:items-center sm:gap-md">
      <label htmlFor={inputId} className="min-w-0 sm:flex-1">
        <span className="block break-words text-body-sm text-ink">{name}</span>
        {caption ? (
          <span className="block text-caption text-ink-tertiary">{caption}</span>
        ) : null}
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
          aria-label={inputLabel}
          className="w-32 tabular-nums"
        />
        <Button type="submit" variant="secondary" pending={pending} disabled={!dirty}>
          Save
        </Button>
      </form>
    </li>
  );
}
