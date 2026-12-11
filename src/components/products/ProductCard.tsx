import Link from "next/link";
import { CertDots } from "@/components/certificates/CertDots";
import { ProductThumb } from "@/components/products/ProductThumb";
import type { CertDots as Dots } from "@/lib/queries/certificates";
import type { ProductRow } from "@/lib/queries/products";
import { formatMYR } from "@/lib/money";
import { plural } from "@/lib/plural";

/** The one flag worth surfacing on a card, most serious first. */
function flagFor(product: ProductRow) {
  if (!product.active) return { label: "Unpublished", tone: "text-ink-tertiary" };
  if (product.flags.includes("missing-image")) {
    return { label: "No image", tone: "text-brand-amber" };
  }
  // Above "not sold": a shelf running out is this week's problem, where a
  // product nothing has been ordered of in two months is this quarter's.
  if (product.flags.includes("low-stock")) {
    return { label: "Low stock", tone: "text-brand-amber" };
  }
  if (product.flags.includes("not-sold-60d")) {
    return { label: "Not sold 60d", tone: "text-brand-amber" };
  }
  return null;
}

export function ProductCard({
  product,
  imageUrl,
  dots,
}: {
  product: ProductRow;
  imageUrl: string | null;
  dots?: Dots;
}) {
  const flag = flagFor(product);

  return (
    <Link
      href={`/products/${product.id}`}
      className="group flex flex-col overflow-hidden rounded-lg border border-hairline bg-canvas transition-all hover:border-hairline-strong hover:shadow-sm motion-safe:hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <div className="relative aspect-4/3 bg-surface-soft">
        <ProductThumb name={product.name} url={imageUrl} />
        {/* One row, so a long category truncates before the flag instead of
            running under it (two-up cards at 390 read "Hand wash No image"
            with one pill on top of the other). */}
        <div className="absolute inset-x-xs top-xs flex items-start justify-between gap-xxs">
          <span
            title={product.category}
            className="min-w-0 truncate rounded-full bg-surface-soft px-sm py-xxs text-[length:var(--text-caption)] text-ink-secondary"
          >
            {product.category}
          </span>
          {flag ? (
            <span
              className={`shrink-0 rounded-full bg-surface-soft px-sm py-xxs text-[length:var(--text-caption)] ${flag.tone}`}
            >
              {flag.label}
            </span>
          ) : null}
        </div>
        {dots ? <CertDots dots={dots} overlay /> : null}
      </div>

      <div className="flex flex-1 flex-col gap-xxs p-md">
        <p
          title={product.name}
          className="line-clamp-2 text-[length:var(--text-body-sm)] font-medium text-ink"
        >
          {product.name}
        </p>
        {/* What the ops team calls it — brand, variant, market — above the
            code, since nobody refers to a product by its generated SKU. */}
        {product.brand || product.variant || product.market ? (
          <p className="truncate text-[length:var(--text-caption)] text-ink-secondary">
            {[product.brand, product.variant, product.market]
              .filter(Boolean)
              .join(" · ")}
          </p>
        ) : null}
        <p className="font-mono wrap-anywhere text-[length:var(--text-caption)] text-ink-tertiary">
          {product.sku} ·{" "}
          {product.family ? `${product.family.code} · ` : ""}
          {product.packSize
            ? `${product.packSize} per ${product.unit}`
            : `per ${product.unit}`}
        </p>
        <p className="mt-auto flex items-baseline gap-xs">
          <span className="font-display text-[length:var(--text-heading-sm)] font-[650] text-ink tabular-nums">
            {formatMYR(product.listPrice.toFixed(2))}
          </span>
          {product.stats.driftPercent === null ? null : (
            <span
              className={`tabular-nums text-[length:var(--text-caption)] ${
                product.stats.driftPercent >= 0
                  ? "text-accent-green"
                  : "text-accent-red"
              }`}
            >
              {product.stats.driftPercent >= 0 ? "+" : ""}
              {product.stats.driftPercent.toFixed(1)}%
            </span>
          )}
        </p>
      </div>

      <p className="border-t border-hairline px-md py-xs text-[length:var(--text-caption)] text-ink-tertiary tabular-nums">
        {Math.round(product.stats.units).toLocaleString("en-MY")} sold ·{" "}
        {plural(product.stats.buyers, "buyer")} ·{" "}
        {formatMYR(product.stats.revenue.toFixed(2))}
        {/* The grid is the default view, so a count only in the table's own
            column would be a count most readers never see. Left out entirely
            where nobody has counted, rather than printed as a dash: the three
            figures beside it are a twelve-month record and this one is today,
            and an empty clause is not worth the confusion. */}
        {product.stockCartons === null
          ? null
          : ` · stock ${product.stockCartons.toLocaleString("en-MY")}`}
      </p>
    </Link>
  );
}
