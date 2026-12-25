import Link from "next/link";
import { BrandBadge } from "@/components/portal/Wordmark";
import { FooterSignOut } from "@/components/shop/FooterSignOut";
import { shopHref } from "@/lib/shop-routes";

const FOOTER_LINK =
  "text-[length:var(--text-caption)] text-ink-secondary hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * A server component.
 *
 * It carried a fourth "Contact" column until 2026-09-18, printing the four
 * `OrgSettings` supplier fields. That whole record is gone — we are the
 * supplier, so there was nobody for it to describe — and the footer is three
 * columns.
 *
 * Every shop page needs a sign-in since 2026-09-23, so whoever reads this
 * footer is signed in. Its account column is the account menu's three rows —
 * My orders, Change password, Sign out — rather than the Sign in and "Request
 * an account" links it carried while the shop was public (2026-09-24).
 */
export function ShopFooter({
  categories,
  viewingAs = false,
}: {
  categories: string[];
  /** A super admin viewing as a buyer has no account here to change or leave. */
  viewingAs?: boolean;
}) {
  const shopCategories = categories.slice(0, 3);

  return (
    <footer className="mt-xxl border-t border-hairline bg-surface">
      <div className="mx-auto grid max-w-page grid-cols-1 gap-lg px-md py-xl sm:grid-cols-2 sm:px-lg md:grid-cols-3">
        <div>
          <BrandBadge className="h-logo-badge-sm" loading="lazy" />
          <p className="mt-sm text-[length:var(--text-caption)] text-ink-tertiary">
            Personal care goods, sold by the carton to businesses across Malaysia.
          </p>
        </div>

        <div className="flex flex-col gap-xs">
          <p className="text-[length:var(--text-caption)] font-semibold text-ink">Shop</p>
          <Link href={shopHref.catalogue()} className={FOOTER_LINK}>
            All products
          </Link>
          {shopCategories.map((category) => (
            <Link key={category} href={shopHref.catalogue({ category })} className={FOOTER_LINK}>
              {category}
            </Link>
          ))}
        </div>

        <div className="flex flex-col gap-xs">
          <p className="text-[length:var(--text-caption)] font-semibold text-ink">Your account</p>
          <Link href={shopHref.orders()} className={FOOTER_LINK}>
            My orders
          </Link>
          {/* A literal, as in the header menu: `/account/password` is shared
              between the two hosts and never rewritten under /shop. */}
          {viewingAs ? null : (
            <>
              <Link href="/account/password" className={FOOTER_LINK}>
                Change password
              </Link>
              <FooterSignOut className={FOOTER_LINK} />
            </>
          )}
        </div>
      </div>

      <div className="border-t border-hairline">
        <div className="mx-auto max-w-page px-md py-sm text-[length:var(--text-caption)] text-ink-tertiary sm:px-lg">
          © 2026 Zen Garden. All prices in Malaysian Ringgit.
        </div>
      </div>
    </footer>
  );
}
