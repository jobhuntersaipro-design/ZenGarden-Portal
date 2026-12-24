"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { UnauthorizedError, requireSuperAdmin } from "@/lib/auth-guards";
import { parseMYR } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { shopPath } from "@/lib/shop-routes";

export type ActionResult<T = undefined> =
  | { success: true; data: T }
  | { success: false; error: string };

const idSchema = z.string().min(1);

/** Blank means "back to the list price"; otherwise a MYR amount above zero. */
const priceSchema = z
  .string()
  .trim()
  .refine((value) => {
    if (value === "") return true;
    try {
      return parseMYR(value).greaterThan(0);
    } catch {
      return false;
    }
  }, "Enter a price above zero, or leave it blank for the list price.");

async function admin() {
  try {
    return { user: await requireSuperAdmin() };
  } catch (cause) {
    if (cause instanceof UnauthorizedError) return { error: cause.message };
    throw cause;
  }
}

function refresh(buyerId: string) {
  revalidatePath(`/admin/buyers/${buyerId}`);
  revalidatePath(`/admin/buyers/${buyerId}/view-as`);
  revalidatePath(shopPath.home(), "layout");
}

/**
 * Sets or clears one buyer's own price for one product (2026-12-24). Super
 * admin only. Returns the price saved, or null when it went back to the list
 * price.
 */
export async function setBuyerPrice(
  buyerId: string,
  productId: string,
  price: string,
): Promise<ActionResult<string | null>> {
  const { user, error } = await admin();
  if (!user) return { success: false, error: error! };
  if (!idSchema.safeParse(buyerId).success || !idSchema.safeParse(productId).success) {
    return { success: false, error: "That product or buyer is gone." };
  }
  const parsed = priceSchema.safeParse(price);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  try {
    const product = await prisma.product.findUnique({
      where: { id: productId },
      select: { sku: true },
    });
    if (!product) return { success: false, error: "That product is gone." };

    const amount = parsed.data === "" ? null : parseMYR(parsed.data);
    await prisma.$transaction(async (tx) => {
      const key = { buyerId_productId: { buyerId, productId } };
      if (amount === null) {
        await tx.buyerPrice.deleteMany({ where: { buyerId, productId } });
      } else {
        await tx.buyerPrice.upsert({
          where: key,
          create: { buyerId, productId, price: amount, updatedById: user.id },
          update: { price: amount, updatedById: user.id },
        });
      }
      await audit(tx, {
        action: "CUSTOMER_UPDATED",
        actorId: user.id,
        buyerId,
        detail: {
          fields: [`price for ${product.sku}`],
          price: amount === null ? null : amount.toFixed(2),
        },
      });
    });

    refresh(buyerId);
    revalidatePath(`/products/${productId}`);
    return { success: true, data: amount === null ? null : amount.toFixed(2) };
  } catch (cause) {
    console.error("[buyer-prices] setBuyerPrice", cause);
    return { success: false, error: "That price could not be saved. Try again." };
  }
}

/** Whether this buyer types their own PO number at checkout (2026-12-24). Super admin only. */
export async function setBuyerOwnPoNumber(
  buyerId: string,
  on: boolean,
): Promise<ActionResult<boolean>> {
  const { user, error } = await admin();
  if (!user) return { success: false, error: error! };
  if (!idSchema.safeParse(buyerId).success || typeof on !== "boolean") {
    return { success: false, error: "That buyer is gone." };
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.buyer.update({ where: { id: buyerId }, data: { ownPoNumber: on } });
      await audit(tx, {
        action: "CUSTOMER_UPDATED",
        actorId: user.id,
        buyerId,
        detail: { fields: ["ownPoNumber"], ownPoNumber: on },
      });
    });
    refresh(buyerId);
    return { success: true, data: on };
  } catch (cause) {
    console.error("[buyer-prices] setBuyerOwnPoNumber", cause);
    return { success: false, error: "That setting could not be saved. Try again." };
  }
}
