import { WebOrderStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import type { OrderPlacer } from "@/lib/purchase-order-document";

/**
 * The two reads the checkout screens need (Phase 32).
 *
 * Both projections are **narrow and asserted by shape in the tests**, for the
 * reason Phase 23 pinned `loadShopViewer`: a `Buyer` carries `remark`, which
 * is an internal note, and a `WebOrder` carries `reviewedBy`, `declinedReason`
 * and the ops trail. None of that belongs on a screen a customer is reading,
 * so widening either select has to be a deliberate edit to one line.
 */

export type ReviewBuyer = {
  name: string;
  address: string | null;
  contactName: string | null;
  email: string | null;
  /** Printed on the purchase order. The buyer's own agreed terms. */
  paymentTerms: string | null;
};

/** Where the order will go — shown on review so the client can check it. */
export async function loadReviewBuyer(
  buyerId: string,
  // `ownPoNumber`: whether checkout asks for their own PO number (2026-12-24).
): Promise<(ReviewBuyer & { ownPoNumber: boolean }) | null> {
  const buyer = await prisma.buyer.findUnique({
    where: { id: buyerId },
    // Deliberately not `remark`: it is the ops team's private note.
    select: {
      name: true,
      address: true,
      contactName: true,
      email: true,
      paymentTerms: true,
      ownPoNumber: true,
    },
  });
  return buyer ?? null;
}

/**
 * The contact about to send the order, for the preview's "Ordered by" (S-02).
 * Read off their own row: the session carries no phone.
 */
export async function loadOrderPlacer(userId: string): Promise<OrderPlacer | null> {
  return prisma.user.findUnique({
    where: { id: userId },
    select: { name: true, email: true, phone: true },
  });
}

export type SentOrder = {
  id: string;
  reference: string;
  buyerReference: string | null;
  total: string;
  placedByEmail: string;
  submittedAt: Date | null;
  /** The generated purchase order, once it exists (Phase 37). */
  documentId: string | null;
};

/**
 * The order that was just sent, by its reference and scoped to the caller's
 * own buyer — so another company's reference, guessed or shared, finds
 * nothing rather than confirming that it exists.
 *
 * A DRAFT is excluded: until it is submitted there is no order to confirm,
 * and the reference on a draft is one the client has never been shown.
 */
export async function loadSentOrder(
  buyerId: string,
  reference: string,
): Promise<SentOrder | null> {
  const order = await prisma.webOrder.findFirst({
    where: {
      reference,
      buyerId,
      status: {
        in: [
          WebOrderStatus.SUBMITTED,
          WebOrderStatus.RECEIVED,
          WebOrderStatus.CONFIRMED,
        ],
      },
    },
    select: {
      id: true,
      reference: true,
      buyerReference: true,
      subtotal: true,
      submittedAt: true,
      documentId: true,
      placedBy: { select: { email: true } },
    },
  });
  if (!order) return null;

  return {
    id: order.id,
    reference: order.reference,
    buyerReference: order.buyerReference,
    total: order.subtotal.toFixed(2),
    placedByEmail: order.placedBy.email,
    submittedAt: order.submittedAt,
    /**
     * Usually null on the first paint, and that is not a bug: the document is
     * rendered in the `after()` that also sends the emails, so this page is
     * built before it exists. It fills in on a reload. The copy below says
     * what is true either way.
     */
    documentId: order.documentId,
  };
}
