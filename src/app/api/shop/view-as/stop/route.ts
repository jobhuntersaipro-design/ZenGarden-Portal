import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { readViewAs } from "@/lib/view-as";
import { VIEW_AS_COOKIE } from "@/lib/view-as-token";

/** Stop viewing: drops the cookie and goes back to that buyer's admin page. */
export async function GET() {
  const viewing = await readViewAs();
  const response = NextResponse.redirect(
    new URL(viewing ? `/admin/buyers/${viewing.buyerId}` : "/", env.APP_URL),
    302,
  );
  response.headers.set("Cache-Control", "no-store");
  response.cookies.delete(VIEW_AS_COOKIE);
  return response;
}
