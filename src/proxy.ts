import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { Role } from "@/generated/prisma/enums";
import { authConfig } from "@/lib/auth.config";
import { VIEW_AS_COOKIE, verifyViewAs } from "@/lib/view-as-token";
// `shop-routes.ts` has no imports of its own, so pulling one function from it
// keeps this file's promise of reading only `process.env` and the JWT.

/**
 * Route protection (docs/specs/02-auth.md §2). Runs on the Node runtime — Next
 * 16 `proxy`, not `middleware`.
 *
 * This instance is built from `authConfig` alone so nothing here imports
 * Prisma: it reads the JWT and nothing else. That makes it defence in depth,
 * not the only check — the authoritative disabled / demoted / signed-out-
 * everywhere check lives in the `jwt` callback in `src/lib/auth.ts`, which
 * every page, Server Action and route handler goes through, and every one of
 * those also calls `requireUser()` or `requireSuperAdmin()`.
 */
const { auth } = NextAuth(authConfig);

/** Reachable signed out. Everything else needs a session. */
const PUBLIC_PATHS = ["/signin", "/forgot-password", "/reset-password"];

/**
 * The storefront host, and where the storefront really lives.
 *
 * Read from `process.env` rather than `src/lib/env.ts` on purpose: that module
 * parses its whole schema at import and throws on a bad key, and this file runs
 * on every request to both hosts — a Zod failure here would 500 the entire
 * application rather than one route. Same rule as the doc comment above.
 *
 * Unset means "one host, everything is the portal", which is what makes
 * `npm run dev` and every preview deployment work: they have one hostname.
 */
const SHOP_HOST = process.env.SHOP_HOST?.trim().toLowerCase() || null;
const SHOP_PREFIX = "/shop";



/** Reachable while `mustChangePassword` is still set. */
const PASSWORD_CHANGE_PATH = "/account/password";

const startsWithPath = (pathname: string, prefix: string) =>
  pathname === prefix || pathname.startsWith(`${prefix}/`);

/** Served from the same path on both hosts, so never rewritten under /shop. */
const isShared = (pathname: string) =>
  startsWithPath(pathname, PASSWORD_CHANGE_PATH) || pathname.startsWith("/api/");

/** Where the portal's View as buyer button lands on the shop host. */
const VIEW_AS_PATH = "/api/shop/view-as";

const toShop = (url: URL) =>
  NextResponse.rewrite(
    new URL(`${SHOP_PREFIX}${url.pathname === "/" ? "" : url.pathname}${url.search}`, url),
  );

export default auth((request) => {
  const { pathname, search } = request.nextUrl;
  const session = request.auth;

  if (pathname.startsWith("/api/auth")) return NextResponse.next();
  // Sends a wrong-host account across, signed in or not — see its route.
  if (pathname === "/api/session/wrong-host") return NextResponse.next();

  const host = request.headers.get("host")?.split(":")[0].toLowerCase() ?? "";
  const onShopHost = Boolean(SHOP_HOST) && host === SHOP_HOST;

  const isPublic = PUBLIC_PATHS.some((path) => startsWithPath(pathname, path));

  // A super admin viewing the shop as a buyer (2026-12-25) has no session on
  // this host. The signature is all that is read here; the row check is
  // `readViewAs`, and an ended view falls to sign-in from the layout.
  if (onShopHost && pathname === VIEW_AS_PATH) return NextResponse.next();
  if (
    onShopHost &&
    !isPublic &&
    !startsWithPath(pathname, PASSWORD_CHANGE_PATH) &&
    verifyViewAs(request.cookies.get(VIEW_AS_COOKIE)?.value, "view")
  ) {
    return isShared(pathname) ? NextResponse.next() : toShop(request.nextUrl);
  }

  if (!session?.user) {
    if (isPublic) return NextResponse.next();
    /**
     * The shop is no longer public (2026-09-23). Phase 17 rewrote a guest's
     * request under /shop and let them browse; since the catalogue became
     * market-scoped there is nothing a guest can correctly be shown — a
     * guest has no buyer and so no market, and the alternative readings
     * ("show them everything" or "show them the unmarketed products") were
     * both declined. So every shop path now asks for a sign-in, with `next`
     * carrying where they were going.
     *
     * Turned back **here** rather than in the storefront layout so it is a
     * real 307 rather than a page that renders and then redirects, and so
     * the decision cannot be reached by a route that forgets to check. The
     * layout refuses a guest as well, because a rule this consequential is
     * worth holding in two places.
     */
    const signin = new URL("/signin", request.nextUrl);
    signin.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(signin);
  }

  // A password the user has been told to change blocks every other page. The
  // sign-out route is exempt so nobody is trapped in the portal.
  if (
    session.user.mustChangePassword &&
    pathname !== PASSWORD_CHANGE_PATH &&
    !isPublic
  ) {
    return NextResponse.redirect(new URL(PASSWORD_CHANGE_PATH, request.nextUrl));
  }

  // The storefront is reachable only through its own host. On the portal host
  // its real paths are a 404 — the same treatment, and the same pinned status,
  // that /admin gets below and for the same reason.
  if (!onShopHost && startsWithPath(pathname, SHOP_PREFIX)) {
    return NextResponse.rewrite(new URL("/not-found", request.nextUrl), {
      status: 404,
    });
  }

  // Sending each audience to its own host is deliberately NOT done here.
  // A cross-host redirect issued from the proxy comes back with its origin
  // stripped — `Location: /` — because both hosts are one deployment, and the
  // browser then bounces against the same host until it gives up
  // (ERR_TOO_MANY_REDIRECTS, measured 2026-09-09). A redirect from a layout
  // survives intact, so both live there instead:
  // `(portal)/layout.tsx` sends a client to the shop, and
  // `(storefront)/shop/layout.tsx` sends staff to the portal. They also run
  // against a real session rather than this token, which is up to five
  // minutes stale.

  // Every shop path needs a session now, so a guest never reaches this line:
  // the unauthenticated branch above redirects them to sign-in rather than
  // rewriting them under /shop. `isShopPrivatePath` is therefore no longer
  // consulted here — the whole shop is private — though
  // `SHOP_PRIVATE_PATHS` is kept in `src/lib/shop-routes.ts` as the list of
  // the account-shaped pages, which other code still reads.
  //
  // Links inside the storefront are written unprefixed and revalidatePath
  // uses the real path — see src/lib/shop-routes.ts, which is the only place
  // either is written.
  //
  // Sign-in, password reset, the forced password change and the API are shared
  // by both audiences and live at their own paths on either host. Rewriting
  // them would send /signin to /shop/signin, which is a 404 — and a signed-in
  // visitor reaches this line, so the unauthenticated early return above does
  // not cover it.
  if (onShopHost && !isPublic && !isShared(pathname)) {
    return toShop(request.nextUrl);
  }

  // 404, never 403: a member must not learn that /admin is a real route.
  // `/not-found` matches no route, so Next renders the app's not-found page.
  // The status is pinned rather than inferred — a rewrite to an unmatched path
  // can otherwise stream out as 200, and a scanner reading status codes would
  // still tell /admin apart from a genuine 404.
  if (
    startsWithPath(pathname, "/admin") &&
    session.user.role !== Role.SUPER_ADMIN
  ) {
    return NextResponse.rewrite(new URL("/not-found", request.nextUrl), {
      status: 404,
    });
  }

  // Nothing here redirects *away* from a public page on the strength of a
  // cookie. This instance never reads the database, so its idea of "signed in"
  // can be up to five minutes out of date — bouncing a visitor off /signin on
  // that basis loops forever against a page that has just decided the session
  // is dead. Sending an already-signed-in visitor to the portal is done by
  // /signin itself, which checks the session for real.

  return NextResponse.next();
});

export const config = {
  matcher: [
    // Everything except Next's own assets and static files — `.lottie` too,
    // or the shop host rewrites the success animation under /shop and 404s
    // it. `/api/auth` is matched on purpose — it is let through in the
    // handler above, where the reason is visible. The web manifest too: a
    // home-screen install reads it signed out, and on the shop host it would
    // otherwise be rewritten under /shop and 404.
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|lottie)$).*)",
  ],
};
