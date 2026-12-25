import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const productFindUnique = vi.fn();
const productFindMany = vi.fn();
const webOrderFindFirst = vi.fn();
const webOrderCreate = vi.fn();
const webOrderUpdate = vi.fn();
const lineUpsert = vi.fn();
const lineUpdateMany = vi.fn();
const lineDeleteMany = vi.fn();
const lineUpdate = vi.fn();
const requireClient = vi.fn();
const webOrderUpdateMany = vi.fn();
const prismaWebOrderFindUnique = vi.fn();
const userFindMany = vi.fn();
// Who is told a shop order has arrived is read off the permission grid, not
// from a hardcoded pair of roles (2026-09-23). Mocked rather than exercised
// through Prisma because `@/lib/permissions/require` pulls in the auth guards
// this file already replaces; the roles it returns are asserted below, and so
// is the key it is asked for.
const rolesWithPermission = vi.fn();
vi.mock("@/lib/permissions/require", () => ({ rolesWithPermission }));

const tx = {
  buyerPrice: { findMany: vi.fn<(args: unknown) => Promise<unknown[]>>(async () => []) },
  webOrder: { findFirst: webOrderFindFirst, update: webOrderUpdate },
  webOrderLine: { update: lineUpdate, upsert: lineUpsert },
};

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: (fn: (client: typeof tx) => unknown) => fn(tx),
    product: { findUnique: productFindUnique, findMany: productFindMany },
    buyerPrice: { findMany: vi.fn(async () => []) },
    user: { findMany: userFindMany },
    webOrder: {
      findUnique: prismaWebOrderFindUnique,
      findFirst: webOrderFindFirst,
      create: webOrderCreate,
      update: webOrderUpdate,
      updateMany: webOrderUpdateMany,
    },
    webOrderLine: {
      upsert: lineUpsert,
      updateMany: lineUpdateMany,
      deleteMany: lineDeleteMany,
    },
  },
}));
vi.mock("@/lib/auth-guards", () => ({
  UnauthorizedError: class UnauthorizedError extends Error {},
  requireClient,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const loadCart = vi.fn();
vi.mock("@/lib/queries/cart", () => ({ loadCart }));
vi.mock("@/lib/env", () => ({ env: { APP_URL: "https://www.example.com" } }));
const sendEmail = vi.fn().mockResolvedValue({ sent: true });
// The combined send's happy path, over the mocked single send; its refusals
// and fallback are `email.test.ts`'s to pin.
const combinedSend = async (to: string[], cc: string[], args: Record<string, unknown>) => {
  const [primary, copied] = to.length > 0 ? [to, cc] : [cc, []];
  await sendEmail({ ...args, to: primary, cc: copied });
  return { sent: [...primary, ...copied], failed: [], skipped: [], combined: true };
};
const sendEmailToAndCc = vi.fn(combinedSend);
vi.mock("@/lib/email", () => ({ sendEmail, sendEmailToAndCc, EACH_SEND_GAP_MS: 0 }));
// Phase 37: the purchase order is rendered and filed before the two mails go,
// and both carry it. Mocked here because what matters at this level is that
// its result reaches the emails — the renderer has its own tests.
const attachWebOrderDocument = vi.fn();
const readStoredWebOrderDocument = vi.fn();
vi.mock("@/lib/web-order-document", () => ({
  attachWebOrderDocument,
  readStoredWebOrderDocument,
}));
// The email's document half (2026-09-18): the real attachment builder, with a
// stand-in preview so no test rasterises a PDF. `document` is null here — the
// facts and line table are covered by `po-email.test.tsx`.
vi.mock("@/lib/po-email", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/po-email")>();
  return {
    ...actual,
    preparePoEmail: async (
      _webOrderId: string,
      reference: string,
      file: { bytes: Uint8Array } | null,
    ) => ({
      document: null,
      preview: Boolean(file),
      attached: Boolean(file),
      attachments: file
        ? actual.poEmailAttachments({
            poNumber: reference,
            pdfBytes: file.bytes,
            previewPng: Buffer.from("png"),
          })
        : undefined,
    }),
  };
});
// `after` runs the notifications once the response is out. Invoked inline
// here so their failure modes are still exercised rather than silently
// skipped — and the returned promise is *kept*, because `submitWebOrder`
// does not await it: without `flushAfter()` a test asserting on an email
// would race the send and read zero calls.
const afterTasks: Promise<unknown>[] = [];
vi.mock("next/server", () => ({
  after: (fn: () => unknown) => {
    afterTasks.push(Promise.resolve(fn()));
  },
}));
const flushAfter = async () => {
  await Promise.all(afterTasks);
  afterTasks.length = 0;
};

const {
  addToCart,
  setCartons,
  removeFromCart,
  submitWebOrder,
  mergeGuestCart,
  addManyToCart,
  saveCheckoutDraft,
} = await import("@/actions/cart");
const { Prisma } = await import("@/generated/prisma/client");

const dec = (v: string) => new Prisma.Decimal(v);

const sellable = {
  id: "p1",
  active: true,
  needsReview: false,
  listPrice: dec("189.00"),
  // In the same market as the signed-in client below. Since 2026-09-23 that
  // is a condition of being orderable at all, not merely of being listed.
  market: "Vietnam",
};

beforeEach(() => {
  vi.resetAllMocks();
  sendEmailToAndCc.mockImplementation(combinedSend);
  // `market` comes from the guard, which reads it off the buyer's row — every
  // cart action is handed it rather than resolving it for itself.
  requireClient.mockResolvedValue({
    id: "c1",
    buyerId: "b1",
    role: "CLIENT",
    market: "Vietnam",
    ownPoNumber: true,
  });
  productFindUnique.mockResolvedValue(sellable);
  productFindMany.mockResolvedValue([sellable]);
  webOrderFindFirst.mockResolvedValue({ id: "cart1", reference: "W-2609-00001", lines: [] });
  lineUpsert.mockResolvedValue({});
  lineUpdateMany.mockResolvedValue({ count: 1 });
  lineUpdate.mockResolvedValue({});
  webOrderUpdate.mockResolvedValue({});
  prismaWebOrderFindUnique.mockResolvedValue(null);
  userFindMany.mockResolvedValue([]);
  rolesWithPermission.mockResolvedValue([
    "SUPER_ADMIN",
    "PRODUCTION_PLANNER",
    "QC",
    "WAREHOUSE",
    "MEMBER",
  ]);
  sendEmail.mockResolvedValue({ sent: true });
  attachWebOrderDocument.mockResolvedValue({
    documentId: "doc1",
    filename: "W-2609-00001 purchase order.pdf",
    bytes: new Uint8Array([37, 80, 68, 70]),
  });
  afterTasks.length = 0;
});

describe("addToCart", () => {
  it("adds the same product twice as one line, not two", async () => {
    await addToCart({ productId: "p1", cartons: 2 });
    const call = lineUpsert.mock.calls[0][0];
    expect(call.where.webOrderId_productId).toEqual({
      webOrderId: "cart1",
      productId: "p1",
    });
    expect(call.update).toEqual({ cartons: { increment: 2 } });
  });

  it("stores cartons and the product, and no price at all", async () => {
    await addToCart({ productId: "p1", cartons: 2 });
    const created = lineUpsert.mock.calls[0][0].create;
    expect(Object.keys(created).sort()).toEqual(["cartons", "productId", "webOrderId"]);
  });

  it.each([
    ["archived", { ...sellable, active: false }],
    ["still needing review", { ...sellable, needsReview: true }],
    ["unpriced", { ...sellable, listPrice: dec("0") }],
    // The one this feature adds: a real, active, priced product that simply
    // belongs to another market. Named by id straight to the action, which
    // is the path a UI filter cannot cover.
    ["in another market", { ...sellable, market: "Mydin" }],
    ["in no market at all", { ...sellable, market: null }],
    ["gone", null],
  ])("refuses a product that is %s", async (_label, product) => {
    productFindUnique.mockResolvedValue(product);
    const result = await addToCart({ productId: "p1", cartons: 1 });
    expect(result.success).toBe(false);
    expect(lineUpsert).not.toHaveBeenCalled();
  });

  it.each([0, -3, 1.5, 10_000])("refuses %s cartons", async (cartons) => {
    const result = await addToCart({ productId: "p1", cartons });
    expect(result.success).toBe(false);
    expect(lineUpsert).not.toHaveBeenCalled();
  });
});

describe("setCartons", () => {
  it("can only touch the caller's own draft", async () => {
    await setCartons({ productId: "p1", cartons: 4 });
    expect(lineUpdateMany.mock.calls[0][0].where.webOrder).toEqual({
      placedById: "c1",
      status: "DRAFT",
    });
  });

  it("says so when the line has already gone", async () => {
    lineUpdateMany.mockResolvedValue({ count: 0 });
    const result = await setCartons({ productId: "p1", cartons: 4 });
    expect(result.success).toBe(false);
    expect(loadCart).not.toHaveBeenCalled();
  });

  it("answers with the caller's re-priced cart, so the screen needs no refresh", async () => {
    const repriced = { id: "cart1", lines: [], subtotal: "756.00", cartonCount: 4 };
    loadCart.mockResolvedValue(repriced);
    const result = await setCartons({ productId: "p1", cartons: 4 });
    // With the market: the cart is re-priced against the caller's own, so a
    // line whose product has left it comes back unavailable rather than
    // priced.
    expect(loadCart).toHaveBeenCalledWith("c1", "Vietnam");
    expect(result).toEqual({ success: true, data: repriced });
  });
});

describe("removeFromCart", () => {
  it("answers with the caller's re-priced cart, so the screen needs no refresh", async () => {
    lineDeleteMany.mockResolvedValue({ count: 1 });
    const repriced = { id: "cart1", lines: [], subtotal: "0.00", cartonCount: 0 };
    loadCart.mockResolvedValue(repriced);
    const result = await removeFromCart("p1");
    expect(lineDeleteMany.mock.calls[0][0].where.webOrder).toEqual({
      placedById: "c1",
      status: "DRAFT",
    });
    // With the market: the cart is re-priced against the caller's own, so a
    // line whose product has left it comes back unavailable rather than
    // priced.
    expect(loadCart).toHaveBeenCalledWith("c1", "Vietnam");
    expect(result).toEqual({ success: true, data: repriced });
  });
});

describe("submitWebOrder", () => {
  const cartWith = (lines: unknown[]) => ({
    id: "cart1",
    reference: "W-2609-00001",
    lines,
  });
  const line = (over: Record<string, unknown> = {}) => ({
    id: "l1",
    cartons: 12,
    product: { packSize: 6, unit: "carton", ...sellable },
    ...over,
  });
  /** The client's own copy, as HTML — what they will actually read. */
  const receiptMarkup = () => {
    const call = sendEmail.mock.calls.find((entry) =>
      entry[0].to.includes("aisha@acme.test"),
    );
    return renderToStaticMarkup(call![0].react);
  };
  /**
   * A valid submission. The PO number is required since 2026-09-20, so every
   * test that is not about that rule has to carry one.
   */
  const SENT = { buyerReference: "ACME-PO-771" };
  /** What `notify` re-reads once the order is written. */
  const notifiable = {
    id: "w1",
    reference: "W-2609-00001",
    buyerReference: null,
    subtotal: dec("2268.00"),
    buyer: { name: "Acme" },
    placedBy: { name: "Aisha", email: "aisha@acme.test" },
    _count: { lines: 1 },
  };

  it("snapshots today's price onto every line — the only place a price is written", async () => {
    webOrderFindFirst.mockResolvedValue(cartWith([line()]));
    await submitWebOrder(SENT);
    const written = lineUpdate.mock.calls[0][0].data;
    expect(written.unitPrice.toFixed(2)).toBe("189.00");
    expect(written.amount.toFixed(2)).toBe("2268.00"); // 12 x 189.00
    expect(written.packSize).toBe(6);
    expect(written.unit).toBe("carton");
  });

  it("snapshots this buyer's own price where one is set (2026-12-24)", async () => {
    webOrderFindFirst.mockResolvedValue(cartWith([line()]));
    tx.buyerPrice.findMany.mockResolvedValueOnce([
      { productId: sellable.id, price: dec("150.00") },
    ]);
    await submitWebOrder(SENT);
    expect(tx.buyerPrice.findMany.mock.calls.at(-1)![0]).toMatchObject({ where: { buyerId: "b1" } });
    const written = lineUpdate.mock.calls[0][0].data;
    expect(written.unitPrice.toFixed(2)).toBe("150.00");
    expect(written.amount.toFixed(2)).toBe("1800.00"); // 12 x 150.00
  });

  it("generates the PO number for a buyer whose switch is off", async () => {
    requireClient.mockResolvedValue({
      id: "c1",
      buyerId: "b1",
      role: "CLIENT",
      market: "Vietnam",
      ownPoNumber: false,
    });
    webOrderFindFirst.mockResolvedValue(cartWith([line()]));
    const result = await submitWebOrder({ buyerReference: "" });
    expect(result.success).toBe(true);
    expect(webOrderUpdate.mock.calls.at(-1)![0].data.buyerReference).toBe("PO-2609-00001");
  });

  it("totals the order from those same figures", async () => {
    webOrderFindFirst.mockResolvedValue(
      cartWith([line(), line({ id: "l2", cartons: 1 })]),
    );
    await submitWebOrder(SENT);
    const update = webOrderUpdate.mock.calls.at(-1)![0].data;
    expect(update.subtotal.toFixed(2)).toBe("2457.00"); // 2268.00 + 189.00
    expect(update.status).toBe("SUBMITTED");
    expect(update.submittedAt).toBeInstanceOf(Date);
  });

  it("refuses an empty cart", async () => {
    webOrderFindFirst.mockResolvedValue(cartWith([]));
    const result = await submitWebOrder(SENT);
    expect(result).toEqual({ success: false, error: "Your order is empty." });
    expect(webOrderUpdate).not.toHaveBeenCalled();
  });

  it("refuses when a line left the shop while the cart sat open", async () => {
    webOrderFindFirst.mockResolvedValue(
      cartWith([line({ product: { packSize: 6, unit: "carton", ...sellable, active: false } })]),
    );
    const result = await submitWebOrder(SENT);
    expect(result.success).toBe(false);
    expect(webOrderUpdate).not.toHaveBeenCalled();
  });

  it("writes no requested delivery date — the team sets the date at confirm", async () => {
    webOrderFindFirst.mockResolvedValue(cartWith([line()]));
    await submitWebOrder(SENT);
    expect(webOrderUpdate.mock.calls.at(-1)![0].data).not.toHaveProperty("requestedDate");
  });

  // Required since 2026-09-20. The form refuses it first; these pin the server,
  // which is what a caller bypassing the form meets.
  it.each([
    ["missing", {}],
    ["empty", { buyerReference: "" }],
    ["whitespace alone", { buyerReference: "   " }],
  ])("refuses an order whose PO number is %s", async (_label, input) => {
    webOrderFindFirst.mockResolvedValue(cartWith([line()]));
    const result = await submitWebOrder(input as { buyerReference: string });
    expect(result).toEqual({ success: false, error: "Enter your PO number." });
    expect(webOrderUpdate).not.toHaveBeenCalled();
  });

  it("stores the PO number trimmed", async () => {
    webOrderFindFirst.mockResolvedValue(cartWith([line()]));
    await submitWebOrder({ buyerReference: "  ACME-PO-771  " });
    expect(webOrderUpdate.mock.calls.at(-1)![0].data.buyerReference).toBe("ACME-PO-771");
  });

  it("sends the client their own receipt, not just the ops notification", async () => {
    webOrderFindFirst.mockResolvedValue(cartWith([line()]));
    prismaWebOrderFindUnique.mockResolvedValue({
      id: "w1",
      reference: "W-2609-00001",
      buyerReference: null,
      subtotal: dec("2268.00"),
      buyer: { name: "Acme" },
      placedBy: { name: "Aisha", email: "aisha@acme.test" },
      _count: { lines: 1 },
    });
    userFindMany.mockResolvedValue([{ email: "ops@lovinghands.test" }]);

    await submitWebOrder(SENT);
    await flushAfter();

    const recipients = sendEmail.mock.calls.map((call) => call[0].to);
    expect(recipients).toContainEqual(["aisha@acme.test"]);
    expect(recipients).toContainEqual(["ops@lovinghands.test"]);
  });

  /**
   * 2026-10-01, the user's choice: one email, to the super admins, with every
   * other staff member copied in. (Refused addresses and the fallback to one
   * email each are pinned in `email.test.ts`.)
   */
  it("sends one staff email: super admins in to, everyone else in cc", async () => {
    webOrderFindFirst.mockResolvedValue(cartWith([line()]));
    prismaWebOrderFindUnique.mockResolvedValue(notifiable);
    userFindMany.mockResolvedValue([
      { email: "member@zengarden.my", role: "MEMBER" },
      { email: "boss@zengarden.my", role: "SUPER_ADMIN" },
      { email: "planner@zengarden.my", role: "PRODUCTION_PLANNER" },
      { email: "owner@zengarden.my", role: "SUPER_ADMIN" },
    ]);

    await submitWebOrder(SENT);
    await flushAfter();

    expect(sendEmailToAndCc).toHaveBeenCalledOnce();
    const [to, cc] = sendEmailToAndCc.mock.calls[0];
    expect(to).toEqual(["boss@zengarden.my", "owner@zengarden.my"]);
    expect(cc).toEqual(["member@zengarden.my", "planner@zengarden.my"]);
    expect(userFindMany.mock.calls[0][0].select).toEqual({ email: true, role: true });
  });

  /**
   * 2026-10-01, the user's own list: super admins, members and production
   * planners. Still intersected with `po.view`, so a role the grid has taken
   * the queue away from is not sent a link it cannot open.
   */
  it("tells super admins, members and production planners who may see the queue", async () => {
    webOrderFindFirst.mockResolvedValue(cartWith([line()]));
    prismaWebOrderFindUnique.mockResolvedValue({
      id: "w1",
      reference: "W-2609-00001",
      buyerReference: null,
      subtotal: dec("2268.00"),
      buyer: { name: "Acme" },
      placedBy: { name: "Aisha", email: "aisha@acme.test" },
      _count: { lines: 1 },
    });
    userFindMany.mockResolvedValue([{ email: "ops@lovinghands.test" }]);

    await submitWebOrder(SENT);
    await flushAfter();

    expect(rolesWithPermission).toHaveBeenCalledWith("po.view");
    expect(userFindMany.mock.calls[0][0].where.role.in).toEqual([
      "SUPER_ADMIN",
      "MEMBER",
      "PRODUCTION_PLANNER",
    ]);
    // Disabled accounts are still left out of it.
    expect(userFindMany.mock.calls[0][0].where.disabledAt).toBeNull();
  });

  it("leaves out a listed role the grid has taken the queue away from", async () => {
    webOrderFindFirst.mockResolvedValue(cartWith([line()]));
    prismaWebOrderFindUnique.mockResolvedValue(notifiable);
    rolesWithPermission.mockResolvedValue(["SUPER_ADMIN", "QC"]);
    userFindMany.mockResolvedValue([]);

    await submitWebOrder(SENT);
    await flushAfter();

    expect(userFindMany.mock.calls[0][0].where.role.in).toEqual(["SUPER_ADMIN"]);
  });

  it("still sends the client their receipt when there is no ops staff to tell", async () => {
    webOrderFindFirst.mockResolvedValue(cartWith([line()]));
    prismaWebOrderFindUnique.mockResolvedValue({
      id: "w1",
      reference: "W-2609-00001",
      buyerReference: null,
      subtotal: dec("2268.00"),
      buyer: { name: "Acme" },
      placedBy: { name: "Aisha", email: "aisha@acme.test" },
      _count: { lines: 1 },
    });
    userFindMany.mockResolvedValue([]);

    await submitWebOrder(SENT);
    await flushAfter();

    expect(sendEmail.mock.calls.map((call) => call[0].to)).toEqual([
      ["aisha@acme.test"],
    ]);
  });

  it("attaches the purchase order to both emails", async () => {
    webOrderFindFirst.mockResolvedValue(cartWith([line()]));
    prismaWebOrderFindUnique.mockResolvedValue(notifiable);
    userFindMany.mockResolvedValue([{ email: "ops@lovinghands.test" }]);

    await submitWebOrder(SENT);
    await flushAfter();

    expect(attachWebOrderDocument).toHaveBeenCalledExactlyOnceWith("cart1");
    for (const call of sendEmail.mock.calls) {
      expect(call[0].attachments).toEqual([
        {
          filename: "W-2609-00001.pdf",
          content: expect.any(Buffer),
          contentType: "application/pdf",
        },
        {
          filename: "W-2609-00001-preview.png",
          content: expect.any(Buffer),
          contentType: "image/png",
          contentId: "po-preview",
        },
      ]);
    }
    // The receipt says the file is there only because it is. Rendered rather
    // than read off a prop: what matters is the sentence the buyer sees.
    expect(receiptMarkup()).toContain("Your purchase order is attached");
  });

  /**
   * The order is already saved by the time the file is drawn. A renderer that
   * fails must cost the attachment and nothing else — not the receipt, and
   * certainly not the order.
   */
  it("still sends both emails, without the file, when it cannot be drawn", async () => {
    attachWebOrderDocument.mockResolvedValue(null);
    webOrderFindFirst.mockResolvedValue(cartWith([line()]));
    prismaWebOrderFindUnique.mockResolvedValue(notifiable);
    userFindMany.mockResolvedValue([{ email: "ops@lovinghands.test" }]);

    const result = await submitWebOrder(SENT);
    await flushAfter();

    expect(result.success).toBe(true);
    expect(sendEmail).toHaveBeenCalledTimes(2);
    for (const call of sendEmail.mock.calls) {
      expect(call[0].attachments).toBeUndefined();
    }
    // And never promises one that is not there.
    expect(receiptMarkup()).not.toContain("attached");
  });

  it("succeeds even when filing the document throws outright", async () => {
    attachWebOrderDocument.mockRejectedValue(new Error("R2 is down"));
    webOrderFindFirst.mockResolvedValue(cartWith([line()]));

    const result = await submitWebOrder(SENT);
    await flushAfter().catch(() => {});

    expect(result).toEqual({ success: true, data: { reference: "W-2609-00001" } });
    // The order itself was written before any of this ran.
    expect(webOrderUpdate.mock.calls.at(-1)![0].data.status).toBe("SUBMITTED");
  });

  it("refuses a caller who is not a client", async () => {
    const { UnauthorizedError } = await import("@/lib/auth-guards");
    requireClient.mockRejectedValue(new UnauthorizedError("not a shop account"));
    const result = await submitWebOrder(SENT);
    expect(result).toEqual({ success: false, error: "not a shop account" });
  });
});

describe("mergeGuestCart", () => {
  it("refuses a guest", async () => {
    const { UnauthorizedError } = await import("@/lib/auth-guards");
    requireClient.mockRejectedValue(new UnauthorizedError("not a shop account"));
    const result = await mergeGuestCart([{ productId: "p1", cartons: 2 }]);
    expect(result).toEqual({ success: false, error: "not a shop account" });
  });

  it("increments an existing line through the same upsert addToCart uses", async () => {
    const result = await mergeGuestCart([{ productId: "p1", cartons: 3 }]);
    const call = lineUpsert.mock.calls[0][0];
    expect(call.where.webOrderId_productId).toEqual({
      webOrderId: "cart1",
      productId: "p1",
    });
    expect(call.update).toEqual({ cartons: { increment: 3 } });
    expect(result).toEqual({ success: true, data: { merged: 1, skipped: 0 } });
  });

  it("skips an unavailable product and reports skipped: 1", async () => {
    productFindMany.mockResolvedValue([{ ...sellable, active: false }]);
    const result = await mergeGuestCart([{ productId: "p1", cartons: 3 }]);
    expect(result).toEqual({ success: true, data: { merged: 0, skipped: 1 } });
    expect(lineUpsert).not.toHaveBeenCalled();
  });

  it("returns merged and skipped counts without opening a cart for an empty array", async () => {
    const result = await mergeGuestCart([]);
    expect(result).toEqual({ success: true, data: { merged: 0, skipped: 0 } });
    expect(webOrderFindFirst).not.toHaveBeenCalled();
    expect(webOrderCreate).not.toHaveBeenCalled();
    expect(productFindMany).not.toHaveBeenCalled();
  });
});

describe("addManyToCart", () => {
  const client = {
    id: "user-1",
    buyerId: "buyer-1",
    role: "CLIENT",
    market: "Vietnam",
  };

  beforeEach(() => {
    requireClient.mockResolvedValue(client);
    webOrderFindFirst.mockResolvedValue({ id: "cart-1" });
    lineUpsert.mockResolvedValue({});
  });

  it("upserts every line in one transaction", async () => {
    productFindMany.mockResolvedValue([
      { id: "p-1", active: true, needsReview: false, listPrice: new Prisma.Decimal("10"), market: "Vietnam" },
      { id: "p-2", active: true, needsReview: false, listPrice: new Prisma.Decimal("20"), market: "Vietnam" },
    ]);

    const result = await addManyToCart({
      lines: [
        { productId: "p-1", cartons: 3 },
        { productId: "p-2", cartons: 2 },
      ],
    });

    expect(result).toEqual({ success: true, data: { added: 2, skipped: 0 } });
    expect(lineUpsert).toHaveBeenCalledTimes(2);
    expect(lineUpsert).toHaveBeenCalledWith({
      where: { webOrderId_productId: { webOrderId: "cart-1", productId: "p-1" } },
      create: { webOrderId: "cart-1", productId: "p-1", cartons: 3 },
      update: { cartons: { increment: 3 } },
    });
  });

  it("reads every product in one query, not one per line", async () => {
    productFindMany.mockResolvedValue([
      { id: "p-1", active: true, needsReview: false, listPrice: new Prisma.Decimal("10"), market: "Vietnam" },
      { id: "p-2", active: true, needsReview: false, listPrice: new Prisma.Decimal("20"), market: "Vietnam" },
    ]);
    await addManyToCart({
      lines: [
        { productId: "p-1", cartons: 1 },
        { productId: "p-2", cartons: 1 },
      ],
    });
    expect(productFindMany).toHaveBeenCalledTimes(1);
    expect(productFindUnique).not.toHaveBeenCalled();
  });

  it("skips a line whose product has left the shop, and counts it", async () => {
    productFindMany.mockResolvedValue([
      { id: "p-1", active: true, needsReview: false, listPrice: new Prisma.Decimal("10"), market: "Vietnam" },
      { id: "p-2", active: false, needsReview: false, listPrice: new Prisma.Decimal("20"), market: "Vietnam" },
    ]);

    const result = await addManyToCart({
      lines: [
        { productId: "p-1", cartons: 1 },
        { productId: "p-2", cartons: 1 },
      ],
    });

    expect(result).toEqual({ success: true, data: { added: 1, skipped: 1 } });
    expect(lineUpsert).toHaveBeenCalledTimes(1);
  });

  it("skips a line whose product is in another market, however live it is", async () => {
    // Both products are active, reviewed and priced. The only difference is
    // the market, and that is the whole point: adding several at once is the
    // bulk path, and a filter on the grid cannot police it.
    productFindMany.mockResolvedValue([
      { id: "p-1", active: true, needsReview: false, listPrice: new Prisma.Decimal("10"), market: "Vietnam" },
      { id: "p-2", active: true, needsReview: false, listPrice: new Prisma.Decimal("20"), market: "Mydin" },
    ]);

    const result = await addManyToCart({
      lines: [
        { productId: "p-1", cartons: 1 },
        { productId: "p-2", cartons: 1 },
      ],
    });

    expect(result).toEqual({ success: true, data: { added: 1, skipped: 1 } });
    expect(lineUpsert).toHaveBeenCalledTimes(1);
    expect(lineUpsert.mock.calls[0][0].where.webOrderId_productId.productId).toBe("p-1");
  });

  it("refuses when every line has left the shop", async () => {
    productFindMany.mockResolvedValue([]);
    const result = await addManyToCart({ lines: [{ productId: "p-1", cartons: 1 }] });
    expect(result).toEqual({
      success: false,
      error: "Those products are not available to order.",
    });
    expect(lineUpsert).not.toHaveBeenCalled();
  });

  it("refuses an empty batch", async () => {
    const result = await addManyToCart({ lines: [] });
    expect(result).toEqual({
      success: false,
      error: "Choose a quantity for at least one variant",
    });
    expect(webOrderFindFirst).not.toHaveBeenCalled();
  });

  it("refuses anyone who is not a client", async () => {
    requireClient.mockRejectedValue(
      new (class extends Error {})("Sign in to order."),
    );
    await expect(
      addManyToCart({ lines: [{ productId: "p-1", cartons: 1 }] }),
    ).rejects.toThrow();
  });
});

describe("saveCheckoutDraft (S-29)", () => {
  it("keeps the typed PO number and note on this client's open cart only", async () => {
    webOrderUpdateMany.mockResolvedValue({ count: 1 });
    const result = await saveCheckoutDraft({ buyerReference: " PO-77 ", notes: "Back door" });
    expect(result).toEqual({ success: true, data: null });
    expect(webOrderUpdateMany).toHaveBeenCalledWith({
      where: { placedById: "c1", status: "DRAFT" },
      data: { buyerReference: "PO-77", notes: "Back door" },
    });
  });

  it("stores a cleared field as nothing rather than an empty string", async () => {
    webOrderUpdateMany.mockResolvedValue({ count: 1 });
    await saveCheckoutDraft({ buyerReference: "  ", notes: "" });
    expect(webOrderUpdateMany.mock.calls[0][0].data).toEqual({
      buyerReference: null,
      notes: null,
    });
  });

  it("writes nothing for somebody who is not a shop account", async () => {
    const { UnauthorizedError } = await import("@/lib/auth-guards");
    requireClient.mockRejectedValue(new UnauthorizedError("not a shop account"));
    const result = await saveCheckoutDraft({ buyerReference: "PO-77", notes: "" });
    expect(result.success).toBe(false);
    expect(webOrderUpdateMany).not.toHaveBeenCalled();
  });
});
