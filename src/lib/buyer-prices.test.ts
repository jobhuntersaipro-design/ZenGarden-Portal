import { describe, expect, it, vi } from "vitest";
import { Prisma } from "@/generated/prisma/client";

const findMany = vi.fn();
vi.mock("@/lib/prisma", () => ({ prisma: { buyerPrice: { findMany } } }));

const { effectivePrice, linesWithBuyerPrices, withBuyerPrices } = await import("@/lib/buyer-prices");
const { submitOrderNoPoSchema, submitOrderSchema } = await import("@/lib/validation/cart");

const dec = (value: string) => new Prisma.Decimal(value);

describe("buyer prices", () => {
  it("pays their own price where set, the list price otherwise", () => {
    expect(effectivePrice(dec("10.00"), dec("8.50")).toFixed(2)).toBe("8.50");
    expect(effectivePrice(dec("10.00"), undefined).toFixed(2)).toBe("10.00");
  });

  it("reads only this buyer's rows, so buyer A's price cannot reach buyer B", async () => {
    findMany.mockImplementation(async ({ where }: { where: { buyerId: string } }) =>
      where.buyerId === "A" ? [{ productId: "p1", price: dec("7.00") }] : [],
    );
    const rows = [
      { id: "p1", listPrice: dec("10.00") },
      { id: "p2", listPrice: dec("12.00") },
    ];
    const forA = await withBuyerPrices("A", rows);
    const forB = await withBuyerPrices("B", rows);
    expect(forA.map((row) => row.listPrice.toFixed(2))).toEqual(["7.00", "12.00"]);
    expect(forB.map((row) => row.listPrice.toFixed(2))).toEqual(["10.00", "12.00"]);
    expect(findMany.mock.calls.every(([args]) => typeof args.where.buyerId === "string")).toBe(true);
  });

  it("prices cart lines by product id", async () => {
    findMany.mockResolvedValue([{ productId: "p1", price: dec("5.00") }]);
    const [line] = await linesWithBuyerPrices("A", [
      { productId: "p1", cartons: 2, product: { listPrice: dec("9.00") } },
    ]);
    expect(line.product.listPrice.toFixed(2)).toBe("5.00");
  });

  it("asks for nothing when there is nothing to price", async () => {
    findMany.mockClear();
    expect(await withBuyerPrices("A", [])).toEqual([]);
    expect(findMany).not.toHaveBeenCalled();
  });
});

describe("PO number switch", () => {
  it("requires it when on, drops it when off", () => {
    expect(submitOrderSchema.safeParse({ buyerReference: "" }).success).toBe(false);
    const off = submitOrderNoPoSchema.safeParse({ buyerReference: "PO-1" });
    expect(off.success && off.data.buyerReference).toBe(null);
    expect(submitOrderNoPoSchema.safeParse({}).success).toBe(true);
  });
});
