"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { Role, WebOrderStatus } from "@/generated/prisma/enums";
import { audit } from "@/lib/audit";
import { UnauthorizedError } from "@/lib/auth-guards";
import { requirePermission } from "@/lib/permissions/require";
import {
  hashPassword,
  sendInviteEmail,
  temporaryPassword,
  uniqueMessage,
} from "@/lib/client-invites";
import { blockedMessage } from "@/lib/buyer-delete-message";
import { registerLabels } from "@/lib/catalog-label-registry";
import { prisma } from "@/lib/prisma";
import { deleteObject } from "@/lib/r2";
import { uniqueUsername } from "@/lib/username";
import { createBuyerSchema, type CreateBuyerInput } from "@/lib/validation/clients";

export type ActionResult<T = undefined> =
  | { success: true; data: T }
  | { success: false; error: string };

/** Shop orders that never block a buyer's delete: a cart, and a declined order. */
const NON_BLOCKING_WEB_ORDER_STATUSES = [WebOrderStatus.DRAFT, WebOrderStatus.DECLINED];

/** Every id these actions take is a real row's cuid — never empty, never absent. */
const idSchema = z.string().min(1);

export type CreatedBuyer = {
  buyerId: string;
  /** Whether the contact's invitation actually left. The rows exist either way. */
  invite: "sent" | "failed";
};

/**
 * The front door a buyer never had: before Phase 23, a `Buyer` existed only as
 * a side effect of confirming a purchase order (`writePurchaseOrder`) or of
 * the seed, so a buyer meant to *start* on the shop could not be entered at
 * all.
 *
 * Phase 26 made the point of contact the shop login, always
 * (docs/specs/26-buyer-management.md §3): one company, one person, one
 * invitation. Two writes in one transaction, then the email **after** it
 * commits. A Resend outage must not roll back a buyer the reader has just
 * typed in; a unique clash must not leave half a buyer behind.
 */
export async function createBuyer(
  input: CreateBuyerInput,
): Promise<ActionResult<CreatedBuyer>> {
  let admin;
  try {
    admin = await requirePermission("buyer.manage");
  } catch (cause) {
    if (cause instanceof UnauthorizedError) return { success: false, error: cause.message };
    throw cause;
  }

  const parsed = createBuyerSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "That buyer could not be created.",
    };
  }
  const { name, contact, market, address, paymentTerms, remark } = parsed.data;

  // Hashed before the transaction opens: bcrypt at cost 12 takes a few hundred
  // milliseconds, and spending that inside a transaction holds a Neon
  // connection open for no reason.
  const password = temporaryPassword();
  const passwordHash = await hashPassword(password);

  let created: { buyerId: string; contact: { name: string; email: string } };
  try {
    created = await prisma.$transaction(async (tx) => {
      const buyer = await tx.buyer.create({
        data: {
          name,
          market,
          address,
          paymentTerms,
          remark,
          // The point of contact is the company's contact too: on a
          // one-person account they are the same human, and the buyer
          // details card should not read blank beside a contacts card that
          // names them.
          contactName: contact.name,
          email: contact.email,
          phone: contact.phone,
        },
        select: { id: true },
      });
      // A market typed into the picker has to join the vocabulary, or it
      // survives only on this one row: the next buyer form would not offer it
      // and no product could be put in the same market, which is the
      // disappearing act `CatalogLabel` exists to end. Inside the transaction,
      // so the buyer and the market land together or not at all — the same
      // call `createProduct` makes for brand, variant and market.
      await registerLabels(tx, { market });
      // Derived, not asked for. Read inside the transaction so two admins
      // creating "siti@…" contacts at once cannot both be handed "siti" —
      // the unique index would still refuse the loser, and `uniqueMessage`
      // would then blame a handle nobody typed.
      const username = await uniqueUsername(tx, contact.email);
      const user = await tx.user.create({
        data: {
          name: contact.name,
          email: contact.email,
          username,
          phone: contact.phone,
          role: Role.CLIENT,
          buyerId: buyer.id,
          passwordHash,
          passwordChangedAt: new Date(),
          mustChangePassword: true,
        },
        select: { id: true, name: true, email: true },
      });
      await audit(tx, {
        action: "CUSTOMER_CREATED",
        actorId: admin.id,
        buyerId: buyer.id,
        subjectUserId: user.id,
        detail: { withContact: true, name },
      });
      return { buyerId: buyer.id, contact: { name: user.name, email: user.email } };
    });
  } catch (cause) {
    if (cause instanceof Prisma.PrismaClientKnownRequestError && cause.code === "P2002") {
      return { success: false, error: uniqueMessage(cause.meta) };
    }
    console.error("[admin-buyers] createBuyer", cause);
    return { success: false, error: "We couldn't create that buyer." };
  }

  const invite: CreatedBuyer["invite"] = (await sendInviteEmail(created.contact, password))
    ? "sent"
    : "failed";

  revalidatePath("/buyers");
  revalidatePath("/admin/buyers");
  return { success: true, data: { buyerId: created.buyerId, invite } };
}

/**
 * A real delete, refused wherever an order points at the row.
 *
 * Postgres would refuse it anyway — `PurchaseOrder.buyerId` and
 * `WebOrder.buyerId` are required with no `onDelete`, so the database
 * restricts. The counts exist to turn that into a sentence naming what is in
 * the way, and to make the button honest before it is pressed.
 *
 * A cart is a `WebOrder` too — `openCart` creates one at DRAFT the moment a
 * signed-in client adds their first item, and Phase 17's guest-cart merge
 * does the same on sign-in — so the web-order count below excludes DRAFT,
 * the same filter `removeBuyerContact` applies for the identical reason.
 * Any draft that survives that filter is deleted here anyway, before the
 * contacts: its `placedById` points at one of this buyer's own contacts,
 * `WebOrder` has no `onDelete` on that relation, and deleting the contact
 * first would throw a foreign-key error. `WebOrderLine.webOrder` cascades
 * (`onDelete: Cascade` in the schema), so deleting the draft order is enough
 * to take its lines with it.
 *
 * A DECLINED shop order never became a sale (no purchase order, no stock
 * moved), so it does not block a super admin either: kim, 2026-12-31, for
 * test buyers left holding declined orders. Those orders go with the buyer,
 * with their generated PO files. Anything accepted, or any purchase order,
 * still refuses.
 *
 * A shipment that holds no orders goes with the buyer too (kim, 2026-12-31:
 * a test buyer's empty land shipment was the hidden block). Its trucks,
 * events, containers and documents cascade. A shipment holding orders refuses.
 */
export async function deleteBuyer(
  buyerId: string,
  confirmName: string,
): Promise<ActionResult> {
  let admin;
  try {
    admin = await requirePermission("buyer.manage");
  } catch (cause) {
    if (cause instanceof UnauthorizedError) return { success: false, error: cause.message };
    throw cause;
  }
  if (!idSchema.safeParse(buyerId).success) {
    return { success: false, error: "That buyer is gone." };
  }

  try {
    const buyer = await prisma.buyer.findUnique({
      where: { id: buyerId },
      select: {
        id: true,
        name: true,
        // Read before the delete: the rows cascade away with the buyer, and
        // these are the only record of which R2 objects were theirs.
        logoKey: true,
        documents: { select: { r2Key: true } },
        webOrders: {
          where: { status: WebOrderStatus.DECLINED },
          select: { reference: true, document: { select: { id: true, r2Key: true } } },
        },
        shipments: {
          select: {
            id: true,
            reference: true,
            documents: { select: { r2Key: true } },
            _count: { select: { orders: true } },
          },
        },
        _count: {
          select: {
            purchaseOrders: true,
            webOrders: { where: { status: { notIn: NON_BLOCKING_WEB_ORDER_STATUSES } } },
            contacts: true,
          },
        },
      },
    });
    if (!buyer) return { success: false, error: "That buyer is gone." };

    if (buyer.name.trim().toLowerCase() !== confirmName.trim().toLowerCase()) {
      return {
        success: false,
        error: "That name doesn't match. Type the buyer's name exactly to delete it.",
      };
    }

    const { purchaseOrders, webOrders, contacts } = buyer._count;
    if (purchaseOrders > 0 || webOrders > 0) {
      return { success: false, error: blockedMessage(purchaseOrders, webOrders) };
    }
    const withOrders = buyer.shipments.filter((shipment) => shipment._count.orders > 0);
    if (withOrders.length > 0) {
      return {
        success: false,
        error: `Shipment ${withOrders.map((shipment) => shipment.reference).join(", ")} holds orders, so this buyer can't be deleted.`,
      };
    }
    const declined = buyer.webOrders;
    if (declined.length > 0 && admin.role !== Role.SUPER_ADMIN) {
      return {
        success: false,
        error: "Only a super admin can delete a buyer with declined shop orders.",
      };
    }
    const declinedDocuments = declined.flatMap((order) => (order.document ? [order.document] : []));

    await prisma.$transaction(async (tx) => {
      // First, and with `buyerId: null`: the foreign key is SET NULL, so an id
      // written here would be blanked by the delete a few lines below.
      await audit(tx, {
        action: "CUSTOMER_DELETED",
        actorId: admin.id,
        detail: {
          name: buyer.name,
          contacts,
          ...(declined.length > 0
            ? { declinedOrders: declined.map((order) => order.reference) }
            : {}),
          ...(buyer.shipments.length > 0
            ? { shipments: buyer.shipments.map((shipment) => shipment.reference) }
            : {}),
        },
      });
      // Before the contacts: a leftover draft or declined order's placedById
      // is one of them. Lines cascade.
      await tx.webOrder.deleteMany({
        where: { buyerId: buyer.id, status: { in: NON_BLOCKING_WEB_ORDER_STATUSES } },
      });
      // Shipment.buyerId restricts. Its children cascade.
      if (buyer.shipments.length > 0) {
        await tx.shipment.deleteMany({
          where: { id: { in: buyer.shipments.map((shipment) => shipment.id) } },
        });
      }
      // After the orders that point at them, before the contacts who may
      // have uploaded them.
      if (declinedDocuments.length > 0) {
        await tx.document.deleteMany({
          where: { id: { in: declinedDocuments.map((document) => document.id) } },
        });
      }
      // role: CLIENT, not buyerId alone: the CHECK constraint enforces
      // CLIENT ⇒ buyerId, not the converse, so nothing in the schema stops a
      // MEMBER row from carrying a buyerId. Nothing sets one today, but an
      // unfiltered deleteMany would hard-delete an ops account from the
      // buyers screen if one ever did — the one thing this room's
      // authorization rule says must never happen.
      await tx.user.deleteMany({ where: { buyerId: buyer.id, role: Role.CLIENT } });
      await tx.buyer.delete({ where: { id: buyer.id } });
    });

    // After the commit, and best-effort: a leftover object costs storage, a
    // failed delete reported as a failed buyer delete would be untrue.
    const keys = [
      buyer.logoKey,
      ...buyer.documents.map((document) => document.r2Key),
      ...declinedDocuments.map((document) => document.r2Key),
      // ponytail: container photos stay in R2 (no key read here); add if a shipment with containers is ever deleted.
      ...buyer.shipments.flatMap((shipment) => shipment.documents.map((document) => document.r2Key)),
    ];
    await Promise.all(
      keys
        .filter((key): key is string => Boolean(key))
        .map((key) =>
          deleteObject(key).catch((cause) =>
            console.error("[admin-buyers] could not delete a stored file", cause),
          ),
        ),
    );

    revalidatePath("/buyers");
    revalidatePath("/admin/buyers");
    return { success: true, data: undefined };
  } catch (cause) {
    if (cause instanceof Prisma.PrismaClientKnownRequestError && cause.code === "P2003") {
      return {
        success: false,
        error: "Something still references this buyer, so it can't be deleted.",
      };
    }
    console.error("[admin-buyers] deleteBuyer", cause);
    return { success: false, error: "We couldn't delete that buyer." };
  }
}
