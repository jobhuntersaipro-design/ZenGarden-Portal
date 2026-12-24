import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatMYR } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { listViewAsRows, type ViewAsRow } from "@/lib/queries/buyer-prices";
import { shopAudience } from "@/lib/shop-market";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "View as buyer · Zen Garden Portal" };

/**
 * What one buyer's shop offers and what they pay (2026-12-24). Read only, and
 * on the portal: staff never sign in as the buyer, so the two hosts' sign-ins
 * stay apart. Super admin only, by the admin layout and the proxy.
 */
export default async function ViewAsBuyerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const buyer = await prisma.buyer.findUnique({
    where: { id },
    select: { id: true, name: true, market: true },
  });
  if (!buyer) notFound();

  const audience = shopAudience(buyer.market, buyer.id);
  const rows = audience.kind === "scoped" ? await listViewAsRows(buyer.id, audience.market) : [];
  const byCategory = new Map<string, ViewAsRow[]>();
  for (const row of rows) byCategory.set(row.category, [...(byCategory.get(row.category) ?? []), row]);

  return (
    <>
      <div className="mb-lg flex flex-wrap items-center justify-between gap-md rounded-lg border border-hairline-strong bg-surface p-md">
        <p className="min-w-0 flex-1 text-[length:var(--text-body-sm)] text-ink">
          Viewing as <span className="font-semibold">{buyer.name}</span>, read only
        </p>
        <Link
          href={`/admin/buyers/${buyer.id}`}
          className="inline-flex min-h-control-md items-center rounded-pill border border-hairline-strong px-md text-[length:var(--text-body-sm)] font-semibold text-ink hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:min-h-control-sm"
        >
          Close
        </Link>
      </div>

      <h1 className="font-display text-[length:var(--text-display-md)] font-[650] text-ink">
        Their shop
      </h1>
      <p className="mt-xxs text-[length:var(--text-body-sm)] text-ink-tertiary">
        {audience.kind === "scoped"
          ? `${rows.length} product${rows.length === 1 ? "" : "s"} in ${audience.market}, at the prices they see.`
          : "This buyer has no market yet, so their shop is empty and says so."}
      </p>

      {[...byCategory.entries()].map(([category, items]) => (
        <section key={category} className="mt-lg rounded-lg border border-hairline bg-canvas p-lg">
          <h2 className="text-[length:var(--text-heading-sm)] font-[650] text-ink">{category}</h2>
          <ul className="mt-sm flex flex-col divide-y divide-hairline">
            {items.map((row) => (
              <li key={row.id} className="flex items-start justify-between gap-md py-sm">
                <span className="min-w-0">
                  <span className="block break-words text-[length:var(--text-body-sm)] text-ink">
                    {row.name}
                  </span>
                  <span className="block break-all font-mono text-[length:var(--text-caption)] text-ink-tertiary">
                    {row.sku}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block tabular-nums text-[length:var(--text-body-md)] font-semibold text-ink">
                    {formatMYR(row.price)}
                  </span>
                  {row.own ? (
                    <span className="block text-[length:var(--text-caption)] text-ink-tertiary">
                      Their own price
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
