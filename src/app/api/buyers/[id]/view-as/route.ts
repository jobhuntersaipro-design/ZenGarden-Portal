import { NextResponse } from "next/server";
import { UnauthorizedError, requireSuperAdmin } from "@/lib/auth-guards";
import { unauthorizedStatus } from "@/lib/permissions/require";
import { prisma } from "@/lib/prisma";
import { shopOrigin } from "@/lib/shop-origin";
import { signViewAs } from "@/lib/view-as-token";

/**
 * View as buyer (2026-12-25): sends a super admin across to the shop with a
 * one-minute ticket naming the buyer. A redirect rather than a link drawn into
 * the page, so the ticket is minted when the button is pressed.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  let adminId: string;
  try {
    ({ id: adminId } = await requireSuperAdmin());
  } catch (cause) {
    if (cause instanceof UnauthorizedError) {
      return NextResponse.json({ error: cause.message }, { status: unauthorizedStatus(cause) });
    }
    throw cause;
  }
  const { id } = await params;
  const [admin, buyer] = await Promise.all([
    prisma.user.findUnique({ where: { id: adminId }, select: { sessionVersion: true } }),
    prisma.buyer.findUnique({ where: { id }, select: { id: true } }),
  ]);
  const origin = shopOrigin();
  if (!admin || !buyer || !origin) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  const url = new URL("/api/shop/view-as", origin);
  url.searchParams.set(
    "ticket",
    signViewAs({ kind: "ticket", adminId, version: admin.sessionVersion, buyerId: buyer.id }),
  );
  const response = NextResponse.redirect(url, 302);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
