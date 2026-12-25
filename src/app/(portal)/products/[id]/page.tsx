import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Role } from "@/generated/prisma/enums";
import { CertDots } from "@/components/certificates/CertDots";
import { loadProductCerts } from "@/lib/queries/certificates";
import { BackLink } from "@/components/portal/BackLink";
import { PageHeader } from "@/components/portal/PageHeader";
import { KpiMoney, KpiTile } from "@/components/dashboard/KpiTile";
import { CountUp } from "@/components/portal/CountUp";
import { FamilyCard } from "@/components/products/FamilyCard";
import { OpenShopOrders } from "@/components/products/OpenShopOrders";
import { ProductBuyerPrices } from "@/components/products/ProductBuyerPrices";
import { OrderHistoryTable } from "@/components/products/OrderHistoryTable";
import { ProductStockCard } from "@/components/stock/ProductStockCard";
import { loadProductStock } from "@/lib/queries/stock";
import {
  PriceTrendChart,
  type TrendMode,
} from "@/components/products/PriceTrendChart";
import { ProductGallery } from "@/components/products/ProductGallery";
import { DeleteProduct } from "@/components/products/DeleteProduct";
import { ProductImageManager } from "@/components/products/ProductImageManager";
import { PublishToggle } from "@/components/products/PublishToggle";
import { ProductSheet } from "@/components/products/ProductSheet";
import { Button } from "@/components/ui/button";
import { WhatTheyBuy } from "@/components/buyers/WhatTheyBuy";
import { getSessionUser } from "@/lib/auth-guards";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatMYR } from "@/lib/money";
import { presignGet } from "@/lib/r2";
import { listProductBuyerPrices } from "@/lib/queries/buyer-prices";
import { loadProduct } from "@/lib/queries/product-detail";
import { listFamilies } from "@/lib/queries/product-families";
import { listAllLabels } from "@/lib/queries/products";
import {
  firstParam,
  parsePagination,
  parseSort,
  type SearchParams,
} from "@/lib/queries/pagination";
import { prisma } from "@/lib/prisma";
import { cartonCbm, pickCarton } from "@/lib/carton";
import { can, requirePagePermission } from "@/lib/permissions/require";
import { withLoadingFloor } from "@/lib/loading-floor";
import { plural } from "@/lib/plural";
import { Breadcrumb } from "@/components/arc/breadcrumb/breadcrumb";

export const dynamic = "force-dynamic";

const HISTORY_SORT_KEYS = [
  "orderId",
  "poNumber",
  "buyerName",
  "poDate",
  "quantity",
  "unitPrice",
  "amount",
  "poTotal",
  "stage",
] as const;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  // The tab title names the record, so it answers the same question the
  // page does and is withheld on the same terms. `can`, not the page
  // guard: metadata has no 404 to render, it just says less.
  if (!(await can("product.view"))) return { title: "Product · Zen Garden Portal" };
  const product = await prisma.product.findUnique({
    where: { id },
    select: { name: true },
  });
  return { title: `${product?.name ?? "Product"} · Zen Garden Portal` };
}

async function ProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  // Phase 48: this destination is what `product.view` names.
  await requirePagePermission("product.view");
  const { id } = await params;
  const query = await searchParams;

  const [data, user, labels, families, stock] = await Promise.all([
    loadProduct(id, presignGet),
    getSessionUser(),
    listAllLabels(),
    listFamilies(),
    loadProductStock(id),
  ]);
  const certs = (await loadProductCerts([id])).get(id);
  if (!data) notFound();
  const carton = data.product;
  const cbm = cartonCbm(carton);

  const isSuperAdmin = user?.role === Role.SUPER_ADMIN;
  // Read only for the person who can set them: nobody else is sent the figures.
  const buyerPrices = isSuperAdmin
    ? await listProductBuyerPrices(id, data.product.market)
    : null;
  const mode: TrendMode =
    firstParam(query, "trend") === "units" ? "units" : "price";

  const sort = parseSort(query, HISTORY_SORT_KEYS, {
    key: "poDate",
    dir: "desc",
  });
  const { page, size, skip, take } = parsePagination(query);

  const sorted = [...data.history].sort((a, b) => {
    const left = a[sort.key as keyof typeof a];
    const right = b[sort.key as keyof typeof b];
    // Order ID and PO number can be blank; a blank compares as empty text,
    // not as the number 0.
    const comparison =
      typeof left === "string" || typeof right === "string"
        ? String(left ?? "").localeCompare(String(right ?? ""))
        : Number(left) - Number(right);
    return sort.dir === "asc" ? comparison : -comparison;
  });
  const rows = sorted
    .slice(skip, skip + take)
    .map((row) => ({ ...row, id: row.lineItemId }));

  const below = data.stats.vsListPercent < 0;
  // An imported product carries 0.00 until someone prices it; "0.0% above
  // list" for that would be a comparison against nothing.
  const unpriced = data.product.listPrice <= 0;

  const eyebrow = [
    data.product.sku,
    data.family?.code,
    data.product.category,
    data.product.packSize
      ? `${data.product.packSize} per ${data.product.unit}`
      : `per ${data.product.unit}`,
    data.product.market,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <BackLink fallbackHref="/products" />
      {/* Arc's breadcrumb (docs/specs/61-arc-preview-switch.md). */}
      <div className="mb-xs">
        <Breadcrumb
          items={[
            { label: "Products", href: "/products" },
            { label: data.product.name },
          ]}
        />
      </div>

      <PageHeader
        eyebrow={eyebrow}
        title={data.product.name}
        action={
          <div className="flex flex-wrap items-center gap-sm">
            {/* Published state and its control together: a pill that says what
                the shop does with this product and the one button that
                changes it. A super admin sees both; everyone else the pill. */}
            {isSuperAdmin ? (
              <PublishToggle
                productId={data.product.id}
                published={data.product.active}
              />
            ) : (
              <span
                className={`rounded-full bg-surface-soft px-sm py-xxs text-[length:var(--text-caption)] ${data.product.active ? "text-accent-green" : "text-ink-tertiary"}`}
              >
                {data.product.active ? "Published" : "Unpublished"}
              </span>
            )}
            {isSuperAdmin ? (
              <ProductSheet
                product={{
                  id: data.product.id,
                  name: data.product.name,
                  sku: data.product.sku,
                  category: data.product.category,
                  unit: data.product.unit,
                  brand: data.product.brand,
                  variant: data.product.variant,
                  packSize: data.product.packSize,
                  cartonsPerPallet: data.product.cartonsPerPallet,
                  ...pickCarton(data.product),
                  market: data.product.market,
                  listPrice: data.product.listPrice.toFixed(2),
                  stockCartons: data.product.stockCartons,
                  description: data.product.description,
                  active: data.product.active,
                  needsReview: data.product.needsReview,
                  familyId: data.product.familyId,
                  newFamily: null,
                }}
                imageCount={data.images.length}
                labels={labels}
                families={families}
                trigger={<Button>Edit product</Button>}
              />
            ) : (
              <span className="rounded-full bg-surface-soft px-sm py-xxs text-[length:var(--text-caption)] text-ink-secondary">
                View only
              </span>
            )}
          </div>
        }
      />

      <div className="grid gap-lg lg:grid-cols-[5fr_7fr]">
        {/* self-start on the column, not only the gallery: an aspect-ratio
            child of a stretched grid row takes its width from the row height,
            and the details card beside it is eleven fields tall (2026-09-09). */}
        <div className="self-start">
          <ProductGallery
            images={data.images}
            productName={data.product.name}
            canEdit={isSuperAdmin}
            audience="staff"
          />
          {isSuperAdmin ? (
            <ProductImageManager
              productId={data.product.id}
              images={data.images}
            />
          ) : null}
        </div>

        <section className="rounded-lg border border-hairline bg-canvas p-lg">
          <div className="flex flex-wrap items-start justify-between gap-md">
            <div>
              <p className="font-mono text-[length:var(--text-eyebrow)] text-ink-tertiary">
                List price
              </p>
              <p className="font-display text-[length:var(--text-display-md)] font-[650] tracking-[-1.36px] text-ink tabular-nums">
                {formatMYR(data.product.listPrice.toFixed(2))}
              </p>
            </div>
            <div className="text-right">
              <p className="font-mono text-[length:var(--text-eyebrow)] text-ink-tertiary">
                Avg billed · 12m
              </p>
              <p className="font-display text-[length:var(--text-heading-md)] font-[650] tracking-[-0.91px] text-ink tabular-nums">
                {formatMYR(data.stats.avgBilled.toFixed(2))}
              </p>
              {/* Recomputes to the figure printed directly above it. */}
              <p
                className={`text-[length:var(--text-caption)] ${below ? "text-brand-amber" : data.stats.vsListPercent > 0 ? "text-accent-green" : "text-ink-tertiary"}`}
              >
                {data.stats.units === 0
                  ? "No sales in this window"
                  : unpriced
                    ? "No list price set yet"
                    : `${Math.abs(data.stats.vsListPercent).toFixed(1)}% ${below ? "below" : "above"} list on average`}
              </p>
            </div>
          </div>

          {certs ? (
            <div className="mt-md flex flex-wrap items-center gap-sm">
              <CertDots certs={certs} size="md" />
              {isSuperAdmin ? (
                <Link
                  href={`/admin/certifications?q=${encodeURIComponent(data.product.sku)}`}
                  className="text-[length:var(--text-body-sm)] text-brand-link underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-focus"
                >
                  Manage certification
                </Link>
              ) : null}
            </div>
          ) : null}

          {data.product.description ? (
            <p className="mt-md text-[length:var(--text-body-md)] text-ink-secondary">
              {data.product.description}
            </p>
          ) : null}

          <dl className="mt-md grid gap-sm sm:grid-cols-3">
            {[
              ["SKU", data.product.sku],
              ["Brand", data.product.brand ?? "—"],
              ["Variant", data.product.variant ?? "—"],
              ["Category", data.product.category],
              [
                "Pack",
                data.product.packSize
                  ? `${data.product.packSize} per ${data.product.unit}`
                  : `per ${data.product.unit}`,
              ],
              ["Market", data.product.market ?? "—"],
              [
                "Per pallet",
                data.product.cartonsPerPallet
                  ? plural(data.product.cartonsPerPallet, "carton")
                  : "—",
              ],
              [
                "Carton (L × W × H)",
                carton.cartonLengthCm && carton.cartonWidthCm && carton.cartonHeightCm
                  ? `${carton.cartonLengthCm} × ${carton.cartonWidthCm} × ${carton.cartonHeightCm} cm`
                  : "—",
              ],
              ["Gross weight", carton.grossWeightKg ? `${carton.grossWeightKg} kg` : "—"],
              ["CBM", cbm ? `${cbm} m³` : "—"],
              /**
               * Cartons, as counted. A dash is "nobody has counted", which is
               * why a zero prints as "0 cartons" rather than falling into the
               * same blank — the two mean different things and the difference
               * is the whole point of the row.
               */
              [
                "Stock",
                data.product.stockCartons === null
                  ? "—"
                  : plural(data.product.stockCartons, "carton"),
              ],
              [
                "First sold",
                data.stats.firstSold ? formatDate(data.stats.firstSold) : "—",
              ],
              [
                "Last sold",
                data.stats.lastSold ? formatDate(data.stats.lastSold) : "—",
              ],
              ["Updated", formatDateTime(data.product.updatedAt)],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="font-mono text-[length:var(--text-eyebrow)] text-ink-tertiary">
                  {label}
                </dt>
                <dd
                  title={value}
                  className="truncate text-[length:var(--text-body-md)] text-ink"
                >
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      {buyerPrices ? (
        <div className="mt-lg">
          <ProductBuyerPrices
            productId={data.product.id}
            productName={data.product.name}
            market={data.product.market}
            listPrice={data.product.listPrice.toFixed(2)}
            rows={buyerPrices}
          />
        </div>
      ) : null}

      {data.family ? (
        <div className="mt-lg">
          <FamilyCard family={data.family} currentId={data.product.id} />
        </div>
      ) : null}

      {/* Three across, never six: the content column is capped, so a sixth of
          it is 101px at 1024 and 177px even at 1920. Every label wrapped and
          the revenue figure ran into the next tile (2026-12-24). */}
      <div className="mt-lg grid grid-cols-2 gap-md sm:grid-cols-3">
        {[
          {
            label: "Revenue · 12m",
            // `KpiMoney`, not a bare `CountUp`: it is what lets the tile step
            // the figure down when the tile is narrow.
            value: <KpiMoney value={data.stats.revenue} />,
            caption: `${data.revenueShare.toFixed(1)}% of all sales`,
            // A full MYR figure does not fit half a phone, and money must not
            // wrap (2026-09-06 review, B5).
            mobileFull: true,
          },
          {
            label: "Units · 12m",
            value: <CountUp value={data.stats.units} format="grouped" />,
            caption: `${data.stats.unitsPerOrder.toLocaleString("en-MY", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} units per order`,
          },
          {
            label: "Orders · 12m",
            value: <CountUp value={data.stats.orders} />,
            caption: `from ${plural(data.stats.buyers, "buyer")}`,
          },
          {
            label: "Price drift · 12m",
            value:
              data.stats.driftPercent === null ? (
                "—"
              ) : (
                <CountUp
                  value={data.stats.driftPercent}
                  format="percent"
                  decimals={1}
                  prefix={data.stats.driftPercent >= 0 ? "+" : ""}
                />
              ),
            caption: "first month billed → last",
          },
          {
            label: "Sales velocity",
            value: <CountUp value={data.stats.velocity} decimals={1} />,
            caption: "units per week, last 8 weeks",
          },
          {
            label: "Attach rate",
            value: (
              <CountUp
                value={data.stats.attachRate}
                format="percent"
                decimals={1}
              />
            ),
            caption: "of all POs in 12 months",
            // Revenue takes a phone row alone, which left this tile alone on
            // the last row beside an empty cell. Full width closes that row.
            mobileFull: true,
          },
        ].map((tile) => (
          <KpiTile
            key={tile.label}
            compact
            mobileFull={"mobileFull" in tile}
            label={tile.label}
            value={tile.value}
            caption={tile.caption}
          />
        ))}
      </div>

      <div className="mt-lg">
        <ProductStockCard productId={data.product.id} rows={stock} />
      </div>

      <div className="mt-lg">
        <PriceTrendChart
          points={data.trend}
          listPrice={data.product.listPrice}
          mode={mode}
        />
      </div>

      {/* `grid-cols-1`, which looks like a no-op below `lg` and is not: without
          it the single column is implicit and sized `auto`, whose minimum is
          the widest card's *min-content*. A truncating row does not shrink a
          track — `min-w-0` on a flex item lowers its floor but its min-content
          contribution is still the whole unwrapped string — so at 390 the
          card measured 408 in a 350 grid and pushed the page to 428.
          `grid-cols-1` is `repeat(1, minmax(0, 1fr))`, and a track with a zero
          minimum is what lets the card shrink and the row truncate as designed
          (context/lessons.md §4). */}
      <div className="mt-lg grid grid-cols-1 gap-lg lg:grid-cols-2">
        <WhatTheyBuy
          hrefBase="/buyers"
          slices={data.buyers}
          measure="value"
          heading="Who buys it"
          showMeasureToggle={false}
        />
        <section className="rounded-lg border border-hairline bg-canvas p-lg">
          <p className="mb-md font-mono text-[length:var(--text-eyebrow)] text-ink-tertiary">
            Bought together
          </p>
          {data.together.length === 0 ? (
            <p className="text-[length:var(--text-body-sm)] text-ink-secondary">
              No other product has shared an order with this one.
            </p>
          ) : (
            <ul className="flex flex-col gap-sm">
              {data.together.map((entry) => (
                <li key={entry.productId} className="flex items-center gap-sm">
                  <Link
                    href={`/products/${entry.productId}`}
                    title={entry.productName}
                    className="min-w-0 flex-1 truncate text-[length:var(--text-body-sm)] text-ink hover:text-brand-link hover:underline"
                  >
                    {entry.productName}
                  </Link>
                  <span className="shrink-0 tabular-nums text-[length:var(--text-caption)] text-ink-tertiary">
                    {entry.coOccurrence.toFixed(0)}% of orders
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Before the history, because it is the part that needs doing. */}
      <OpenShopOrders rows={data.openShopOrders} />

      <section className="mt-lg">
        <p className="mb-sm font-mono text-[length:var(--text-eyebrow)] text-ink-tertiary">
          {/* Same window and same rows as the tiles above (docs/specs §2). */}
          Order history · last 12 months · {data.stats.orders} purchase orders
        </p>
        <OrderHistoryTable
          rows={rows}
          sort={sort}
          page={page}
          size={size}
          total={data.history.length}
        />
      </section>

      {/* Last on the page, as the buyer's is: a delete should be found by
          someone looking for it, not met on the way to something else. */}
      {isSuperAdmin ? (
        <DeleteProduct
          productId={data.product.id}
          name={data.product.name}
          images={data.images.length}
          purchaseOrderLines={data.references.purchaseOrderLines}
          shopOrderLines={data.references.shopOrderLines}
        />
      ) : null}
    </>
  );
}

export default withLoadingFloor(ProductPage);
