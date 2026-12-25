import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { shopOrigin } from "@/lib/shop-origin";
import { resolveViewAs } from "@/lib/view-as";
import {
  VIEW_AS_COOKIE,
  VIEW_AS_SECONDS,
  signViewAs,
  verifyViewAs,
} from "@/lib/view-as-token";

/**
 * The shop's side of View as buyer: swaps the portal's one-minute ticket for
 * this host's own cookie. A ticket that is old or forged goes to the portal,
 * where the button is.
 */
export async function GET(request: Request) {
  const claim = verifyViewAs(new URL(request.url).searchParams.get("ticket"), "ticket");
  const origin = shopOrigin();
  if (!claim || !origin || !(await resolveViewAs(claim))) {
    return NextResponse.redirect(env.APP_URL, 302);
  }

  const response = NextResponse.redirect(new URL("/", origin), 302);
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set(VIEW_AS_COOKIE, signViewAs({ ...claim, kind: "view" }), {
    httpOnly: true,
    secure: origin.startsWith("https:"),
    sameSite: "lax",
    path: "/",
    maxAge: VIEW_AS_SECONDS.view,
  });
  return response;
}
