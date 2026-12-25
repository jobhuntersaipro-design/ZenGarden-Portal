"use client";

import { useState, useTransition } from "react";
import { setBuyerPrice } from "@/actions/buyer-prices";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatMYR, parseMYR } from "@/lib/money";
import { toast } from "@/lib/toast";

/**
 * What the typed price means: null is "the list price", which is a blank box
 * or the list price itself, so that a later change to it still reaches this
 * buyer. Undefined is not a price.
 */
function readPrice(typed: string, listPrice: string): string | null | undefined {
  if (typed.trim() === "") return null;
  try {
    const amount = parseMYR(typed).toDecimalPlaces(2);
    if (amount.lessThanOrEqualTo(0)) return undefined;
    return amount.equals(parseMYR(listPrice)) ? null : amount.toFixed(2);
  } catch {
    return undefined;
  }
}

/**
 * One buyer's price for one product, as a list row with its own Save. The
 * buyer page lists products and the product page lists buyers; both edit the
 * same figure through this row. The box always holds the price they pay now,
 * and a change is asked about before it is saved (2026-12-25).
 */
export function BuyerPriceField({
  buyerId,
  buyerName,
  productId,
  productName,
  listPrice,
  ownPrice,
  title,
  caption,
}: {
  buyerId: string;
  buyerName: string;
  productId: string;
  productName: string;
  listPrice: string;
  ownPrice: string | null;
  title: string;
  caption?: React.ReactNode;
}) {
  const [own, setOwn] = useState(ownPrice);
  // Follow the server when it says something new, such as the same price
  // changed from the other page.
  const [seen, setSeen] = useState(ownPrice);
  if (seen !== ownPrice) {
    setSeen(ownPrice);
    setOwn(ownPrice);
  }
  // Null until somebody types, so the box follows the price underneath it.
  const [draft, setDraft] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [pending, startTransition] = useTransition();

  const current = own ?? listPrice;
  const next = draft === null ? own : readPrice(draft, listPrice);
  const inputId = `price-${buyerId}-${productId}`;

  const ask = () => {
    if (next === undefined) {
      toast.error("Enter a price above zero, or clear the box for the list price.");
    } else if (next === own) {
      setDraft(null);
    } else {
      setAsking(true);
    }
  };

  const cancel = () => {
    if (pending) return;
    setAsking(false);
    setDraft(null);
  };

  const save = () =>
    startTransition(async () => {
      try {
        const result = await setBuyerPrice(buyerId, productId, next ?? "");
        if (!result.success) {
          toast.error(result.error);
          return;
        }
        setOwn(result.data);
        setDraft(null);
        setAsking(false);
        toast.success(
          result.data
            ? `${buyerName} now pays ${formatMYR(result.data)} for ${productName}`
            : `${buyerName} now pays the list price for ${productName}`,
        );
      } catch {
        toast.error("We couldn't reach the server. Try again.");
      }
    });

  return (
    <li className="flex flex-col gap-xs py-sm sm:flex-row sm:items-center sm:gap-md">
      <label htmlFor={inputId} className="min-w-0 sm:flex-1">
        <span className="block break-words text-body-sm text-ink">{title}</span>
        <span className="block text-caption text-ink-tertiary">
          {caption}
          {own ? <span className="whitespace-nowrap font-semibold text-ink-secondary">Own price</span> : null}
        </span>
      </label>
      <form
        className="flex items-center gap-xs"
        onSubmit={(event) => {
          event.preventDefault();
          ask();
        }}
      >
        <span aria-hidden className="text-body-sm text-ink-tertiary">
          RM
        </span>
        <Input
          id={inputId}
          inputMode="decimal"
          value={draft ?? current}
          onChange={(event) => setDraft(event.target.value)}
          onFocus={(event) => event.target.select()}
          aria-label={`${title}, price in RM`}
          className="w-32 tabular-nums"
        />
        <Button type="submit" variant="secondary" disabled={draft === null || draft === current}>
          Save
        </Button>
      </form>

      <Dialog open={asking} onOpenChange={(open) => (open ? undefined : cancel())}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change this price?</DialogTitle>
            <DialogDescription>
              {productName}, for {buyerName} only. It applies from their next order.
            </DialogDescription>
          </DialogHeader>
          <dl className="grid grid-cols-2 gap-md">
            {[
              ["Price now", current, own === null],
              ["New price", next ?? listPrice, next === null],
            ].map(([label, price, isList]) => (
              <div key={String(label)}>
                <dt className="text-caption text-ink-tertiary">{label}</dt>
                <dd className="text-heading-sm font-[650] text-ink tabular-nums">
                  {formatMYR(String(price))}
                </dd>
                {isList ? <dd className="text-caption text-ink-tertiary">List price</dd> : null}
              </div>
            ))}
          </dl>
          <DialogFooter>
            <Button variant="secondary" onClick={cancel} disabled={pending}>
              Cancel
            </Button>
            <Button onClick={save} pending={pending}>
              Change price
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </li>
  );
}
