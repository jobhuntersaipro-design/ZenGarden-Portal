import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { Role } from "@/generated/prisma/enums";
import { signOut } from "@/lib/auth";
import { getSessionUser } from "@/lib/auth-guards";
import { env } from "@/lib/env";
import { shopOrigin } from "@/lib/shop-origin";

/**
 * Where a layout sends an account that belongs on the other host: staff on the
 * shop, a client on the portal. The session is signed out on **this** host
 * before the redirect, so each host only ever keeps its own kind of account.
 *
 * Without the sign-out, staff on the shop and a client on the portal in one
 * browser sent each other back and forth for good — a blank tab flipping
 * between the two addresses (reported 2026-12-30). Sessions are host-only, so
 * the other host's session is untouched.
 *
 * A GET that signs out, but only an account this host would refuse anyway,
 * so a link to it cannot sign anyone out of where they belong. It always goes
 * across, signed in or not: a soft navigation fetches it once as RSC (which
 * signs out, then fails on the cross-origin hop) and the browser fetches it
 * again, by then signed out — that second visit still has to land on the
 * other host. The proxy lets it through without a session for the same reason.
 */
export async function GET(request: Request) {
  const host = (await headers()).get("host")?.split(":")[0].toLowerCase();
  const onShopHost = Boolean(env.SHOP_HOST) && host === env.SHOP_HOST?.trim().toLowerCase();
  const shop = shopOrigin();
  const user = await getSessionUser();
  const isClient = user?.role === Role.CLIENT;
  const target = onShopHost ? env.APP_URL : shop;
  if (!target) return NextResponse.redirect(new URL("/", request.url), 302);

  if (user && (onShopHost ? !isClient : isClient)) await signOut({ redirect: false });
  return NextResponse.redirect(target, 302);
}
