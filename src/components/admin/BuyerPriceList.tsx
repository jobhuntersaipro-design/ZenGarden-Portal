"use client";

import { useState } from "react";
import { BuyerPriceField } from "@/components/admin/BuyerPriceField";
import {
  FilterToolbar,
  type FilterField,
} from "@/components/arc/filter-toolbar/filter-toolbar";
import { Pagination } from "@/components/arc/pagination/pagination";
import { SearchField } from "@/components/arc/search-field/search-field";
import {
  filterPriceRows,
  LIST_PRICE,
  OWN_PRICE,
  type BuyerPriceRow,
  type PriceRowFilters,
} from "@/lib/buyer-price-rows";
import { formatMYR } from "@/lib/money";
import { pageRange } from "@/lib/queries/pagination";

const PAGE_SIZE = 10;

const distinct = (values: (string | null)[]) =>
  [...new Set(values.filter((value): value is string => Boolean(value)))].sort();

/**
 * One buyer's prices, searched, filtered and paged in the browser: the card
 * shares its page with an activity feed that already owns `?page=`, and a
 * market is at most a few hundred rows (`PagedList` is the same decision).
 */
export function BuyerPriceList({
  buyerId,
  buyerName,
  rows,
}: {
  buyerId: string;
  buyerName: string;
  rows: BuyerPriceRow[];
}) {
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<PriceRowFilters>({});
  const [page, setPage] = useState(1);

  const narrow = (next: PriceRowFilters) => {
    setFilters(next);
    setPage(1);
  };

  const brands = distinct(rows.map((row) => row.brand));
  const categories = distinct(rows.map((row) => row.category));
  // A menu with one option is a label, so a field shows up once it can narrow.
  const fields: FilterField[] = [
    { id: "price", label: "Price", options: [OWN_PRICE, LIST_PRICE] },
    ...(brands.length > 1 ? [{ id: "brand", label: "Brand", options: brands }] : []),
    ...(categories.length > 1
      ? [{ id: "category", label: "Category", options: categories }]
      : []),
  ];

  const found = filterPriceRows(rows, query, filters);
  const pages = pageRange(1, PAGE_SIZE, found.length).pages;
  // Clearing an own price under the "Own price" filter can empty the last page.
  const current = Math.min(page, pages);
  const { from, to } = pageRange(current, PAGE_SIZE, found.length);
  const shown = found.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  return (
    <div className="mt-md">
      <div className="flex flex-col gap-sm sm:flex-row sm:items-end">
        <div className="sm:w-72">
          <SearchField
            label="Search products"
            placeholder="Name or SKU"
            value={query}
            onValueChange={(value) => {
              setQuery(value);
              setPage(1);
            }}
          />
        </div>
        <div className="min-w-0 sm:flex-1">
          <FilterToolbar
            label="Price filters"
            filters={fields.flatMap((field) => {
              const value = filters[field.id as keyof PriceRowFilters];
              return value ? [{ id: field.id, label: field.label, value }] : [];
            })}
            onRemove={(id) => narrow({ ...filters, [id]: undefined })}
            onClearAll={() => narrow({})}
            addFilter={{
              fields,
              label: "Add filter",
              onAdd: (filter) => narrow({ ...filters, [filter.id]: filter.value }),
            }}
          />
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="mt-md border-t border-hairline pt-md text-body-sm text-ink-secondary">
          No products match. Try another word or clear the filters.
        </p>
      ) : (
        <ul className="mt-md flex flex-col divide-y divide-hairline border-y border-hairline">
          {shown.map((row) => (
            <BuyerPriceField
              key={row.productId}
              buyerId={buyerId}
              buyerName={buyerName}
              productId={row.productId}
              productName={row.name}
              listPrice={row.listPrice}
              ownPrice={row.ownPrice}
              title={row.name}
              caption={
                <span className="font-mono">
                  <span className="break-all">{row.sku}</span>{" "}
                  <span className="whitespace-nowrap">· list {formatMYR(row.listPrice)}</span>
                  {row.hidden ? <span className="whitespace-nowrap"> · not in the shop</span> : null}{" "}
                </span>
              }
            />
          ))}
        </ul>
      )}

      {found.length > 0 ? (
        <div className="mt-sm flex flex-wrap items-center justify-between gap-md">
          <span className="tabular-nums text-body-sm text-ink-secondary">
            {from}–{to} of {found.length}
          </span>
          {pages > 1 ? (
            <Pagination page={current} pageCount={pages} onPageChange={setPage} label="Price pages" />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
