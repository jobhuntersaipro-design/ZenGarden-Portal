import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Eye } from "lucide-react";
import { Role, WebOrderStatus } from "@/generated/prisma/enums";
import { BuyerActivity } from "@/components/admin/BuyerActivity";
import { BuyerShopSettings } from "@/components/admin/BuyerShopSettings";
import { DeleteBuyer } from "@/components/admin/DeleteBuyer";
import { BuyerContactsCard } from "@/components/buyers/BuyerContactsCard";
import { BuyerDetailsCard } from "@/components/buyers/BuyerDetailsCard";
import { BuyerDocumentsCard } from "@/components/buyers/BuyerDocumentsCard";
import { BuyerLogo } from "@/components/buyers/BuyerLogo";
import { listBuyerDocuments, listDocumentFolders } from "@/lib/queries/buyer-documents";
import { listBuyerPriceRows } from "@/lib/queries/buyer-prices";
import { buyerLogoUrl } from "@/lib/validation/buyer-files";
import { LinkSpinner } from "@/components/portal/LinkSpinner";
import { Rise } from "@/components/portal/Rise";
import { Button } from "@/components/ui/button";
import { PersonAvatar } from "@/components/ui/person";
import { formatDate } from "@/lib/dates";
import { loadBuyerActivity } from "@/lib/queries/buyer-activity";
import { ACTIVITY_KINDS, type ActivityKind } from "@/lib/queries/buyer-activity-entries";
import { listBuyerContacts } from "@/lib/queries/clients";
import { firstParam, parsePagination, type SearchParams } from "@/lib/queries/pagination";
import { prisma } from "@/lib/prisma";
import { listLabels } from "@/lib/queries/products";
import { withLoadingFloor } from "@/lib/loading-floor";

export const dynamic = "force-dynamic";

async function loadBuyer(id: string) {
  return prisma.buyer.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      contactName: true,
      email: true,
      phone: true,
      address: true,
      paymentTerms: true,
      market: true,
      ownPoNumber: true,
      remark: true,
      logoKey: true,
      createdAt: true,
      // A cart is a `WebOrder` too — `openCart` creates one at DRAFT the
      // moment a signed-in client adds their first item — so this must agree
      // with `deleteBuyer`'s own filter (`src/actions/admin-buyers.ts`) or the
      // danger zone would disable Delete and tell the reader an order blocks
      // it when all that happened is an abandoned cart.
      _count: {
        select: {
          purchaseOrders: true,
          webOrders: { where: { status: { not: WebOrderStatus.DRAFT } } },
          // role: CLIENT — matches `listBuyerContacts`'s own filter, or the
          // danger-zone sentence could count a contact the card above it
          // does not list.
          contacts: { where: { role: Role.CLIENT } },
        },
      },
      // Declined orders don't block a super admin's delete (`deleteBuyer`);
      // the danger zone subtracts them from the count above.
      webOrders: { where: { status: WebOrderStatus.DECLINED }, select: { id: true } },
      // Empty shipments go with the buyer; one holding orders blocks.
      shipments: { select: { _count: { select: { orders: true } } } },
      purchaseOrders: {
        orderBy: { poDate: "asc" },
        take: 1,
        select: { poDate: true },
      },
    },
  });
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const buyer = await prisma.buyer.findUnique({ where: { id }, select: { name: true } });
  return { title: `${buyer?.name ?? "Buyer"} · Zen Garden Portal` };
}

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

async function AdminBuyerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { id } = await params;
  const query = await searchParams;

  const kindParam = firstParam(query, "kind") as ActivityKind;
  const kind = ACTIVITY_KINDS.includes(kindParam) ? kindParam : "all";
  const { page } = parsePagination(query);

  const [buyer, contacts, markets, documents, knownFolders] = await Promise.all([
    loadBuyer(id),
    listBuyerContacts(id),
    // The MARKET vocabulary for the edit sheet's picker — the same list
    // `Product.market` is chosen from, so the two sides can be matched.
    listLabels("market"),
    listBuyerDocuments(id),
    listDocumentFolders(),
  ]);
  if (!buyer) notFound();
  const logoUrl = buyerLogoUrl(buyer.id, buyer.logoKey);

  const [activity, priceRows] = await Promise.all([
    loadBuyerActivity(id, { page, kind }),
    listBuyerPriceRows(id, buyer.market),
  ]);
  const orders = buyer._count.purchaseOrders + buyer._count.webOrders;
  // "Since" is their first order where there is one, otherwise the day the
  // row was created — a buyer entered from the shop has no PO to date them by.
  const since = buyer.purchaseOrders[0]?.poDate ?? buyer.createdAt;

  return (
    <>
      <Link
        href="/admin/buyers"
        className="mb-md inline-flex min-h-control-md items-center rounded-xxs text-[length:var(--text-body-sm)] text-brand-link underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:min-h-0"
      >
        ‹ Buyer management
      </Link>

      {/* The hero: who this is, at a glance, before the cards ask for
          attention. The monogram is the same `PersonAvatar` the table uses,
          so a buyer looks the same here as in the row that led here. */}
      <Rise index={0}>
        {/* Stacked below `sm`: three flex siblings on one 350px line handed the
            name a column a few letters wide and it broke one character per
            line (measured at 390px). */}
        <section className="mb-lg flex flex-col items-start gap-md rounded-lg border border-hairline bg-canvas p-lg sm:flex-row sm:items-center">
          {/* The company's own logo, above its name, where there is one
              (2026-09-24); the monogram the table uses where there is not. */}
          {logoUrl ? null : <PersonAvatar name={buyer.name} size="lg" />}
          <div className="w-full min-w-0 sm:w-auto sm:flex-1">
            {logoUrl ? (
              <div className="mb-sm">
                <BuyerLogo url={logoUrl} name={buyer.name} />
              </div>
            ) : null}
            <p className="font-mono text-[length:var(--text-eyebrow)] text-ink-tertiary">Buyer</p>
            <div className="flex flex-wrap items-center gap-x-md gap-y-xs">
              <h1 className="min-w-0 font-display text-[length:var(--text-display-md)] font-[650] tracking-[-1.36px] text-ink break-words">
                {buyer.name}
              </h1>
              <Button asChild variant="secondary">
                {/* A plain anchor: the route crosses to the shop's host. */}
                <a href={`/api/buyers/${buyer.id}/view-as`} target="_blank" rel="noopener">
                  <Eye aria-hidden className="size-4" />
                  View as buyer
                  <span className="sr-only">(opens the shop in a new tab)</span>
                </a>
              </Button>
            </div>
            <p className="mt-xxs text-[length:var(--text-body-sm)] text-ink-secondary">
              Since {formatDate(since.toISOString())} · {plural(orders, "order")} ·{" "}
              {plural(buyer._count.contacts, "shop contact")}
            </p>
          </div>
          <Link
            href={`/buyers/${buyer.id}`}
            className="inline-flex min-h-control-md shrink-0 items-center gap-xxs rounded-xxs text-[length:var(--text-body-sm)] text-brand-link underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:min-h-0"
          >
            <LinkSpinner />
            View analytics ›
          </Link>
        </section>
      </Rise>

      <div className="grid gap-lg lg:grid-cols-2">
        {/* `min-w-0` on both grid items: unlike `/buyers/[id]`, which gives
            `BuyerContactsCard` a full-width row of its own, this page puts it
            beside `BuyerDetailsCard` in one two-column grid — the first time
            either card has had to shrink below its content's natural width.
            A grid item's default `min-width: auto` refuses that (the same
            trap flex items fall into), so a shop contact's name/email row
            forced the whole grid — and the page — 13px wider than the
            viewport at 390px. Found by Phase 25's own overflow sweep. */}
        <Rise index={1} className="min-w-0">
          <BuyerDetailsCard
            buyer={{
              id: buyer.id,
              name: buyer.name,
              contactName: buyer.contactName,
              email: buyer.email,
              phone: buyer.phone,
              address: buyer.address,
              paymentTerms: buyer.paymentTerms,
              market: buyer.market,
              remark: buyer.remark,
              since: buyer.purchaseOrders[0]?.poDate.toISOString() ?? null,
              logoUrl,
            }}
            markets={markets}
            // This route is super-admin-only twice over: the layout redirects
            // and the proxy 404s. Anyone rendering this can rename.
            canRename
          />
        </Rise>
        <Rise index={2} className="min-w-0">
          <BuyerContactsCard buyerId={buyer.id} contacts={contacts} canManage />
        </Rise>
      </div>

      <Rise index={3} className="mt-lg">
        <BuyerDocumentsCard
          buyerId={buyer.id}
          folders={documents}
          knownFolders={knownFolders}
          // Super-admin-only route: whoever reads this holds buyer.manage.
          canManage
        />
      </Rise>

      <Rise index={4} className="mt-lg">
        <BuyerShopSettings
          buyerId={buyer.id}
          buyerName={buyer.name}
          market={buyer.market}
          ownPoNumber={buyer.ownPoNumber}
          rows={priceRows}
        />
      </Rise>

      <Rise index={5} className="mt-lg">
        <BuyerActivity
          entries={activity.entries}
          total={activity.total}
          kind={kind}
          page={page}
          failedWindowHours={activity.failedWindowHours}
          now={activity.readAt}
        />
      </Rise>

      <Rise index={6} className="mt-lg">
        <DeleteBuyer
          buyerId={buyer.id}
          name={buyer.name}
          contacts={buyer._count.contacts}
          purchaseOrders={buyer._count.purchaseOrders}
          webOrders={buyer._count.webOrders - buyer.webOrders.length}
          declinedOrders={buyer.webOrders.length}
          shipments={buyer.shipments.length}
          shipmentsWithOrders={buyer.shipments.filter((s) => s._count.orders > 0).length}
        />
      </Rise>
    </>
  );
}

export default withLoadingFloor(AdminBuyerPage);
