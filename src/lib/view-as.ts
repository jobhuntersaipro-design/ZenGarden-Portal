import { cache } from "react";
import { cookies } from "next/headers";
import { Role } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { VIEW_AS_COOKIE, verifyViewAs, type ViewAsClaim } from "@/lib/view-as-token";

/**
 * The buyer a claim names, if whoever signed it is still a super admin with
 * that same sign-in. Read from the row each time, as `requireClient` does, so
 * a demoted or signed-out admin stops seeing the shop now.
 */
export async function resolveViewAs(claim: ViewAsClaim | null) {
  if (!claim) return null;
  const [admin, buyer] = await Promise.all([
    prisma.user.findUnique({
      where: { id: claim.adminId },
      select: { role: true, disabledAt: true, sessionVersion: true },
    }),
    prisma.buyer.findUnique({
      where: { id: claim.buyerId },
      select: { id: true, name: true, market: true },
    }),
  ]);
  if (
    !buyer ||
    admin?.role !== Role.SUPER_ADMIN ||
    admin.disabledAt ||
    admin.sessionVersion !== claim.version
  ) {
    return null;
  }
  return { buyerId: buyer.id, buyerName: buyer.name, market: buyer.market };
}

/** Which buyer this browser is viewing the shop as, or null. One read per render. */
export const readViewAs = cache(async () =>
  resolveViewAs(verifyViewAs((await cookies()).get(VIEW_AS_COOKIE)?.value, "view")),
);
