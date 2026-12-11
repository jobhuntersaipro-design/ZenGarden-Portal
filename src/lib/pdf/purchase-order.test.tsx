import { describe, expect, it } from "vitest";
import { codePieces, renderPurchaseOrderPdf } from "@/lib/pdf/purchase-order";
import type { PoDocumentData } from "@/lib/purchase-order-document";

/**
 * The renderer is exercised for real — no mock — because the failure it can
 * have is a layout engine that will not load, and only running it proves it
 * does. What is asserted is that bytes come back and that they are a PDF; how
 * the page *looks* is checked by eye against the on-screen preview, which is
 * what §7 of the spec records.
 */
const document: PoDocumentData = {
  orderId: "W-2609-00015",
  poNumber: "ACME-PO-771",
  orderDate: "15 Sep 2026",
  deliveryDate: null,
  awaitingConfirmation: true,
  paymentTerms: "45 days",
  currency: "MYR",
  buyer: {
    name: "Acme Industrial Sdn Bhd",
    address: "12 Jalan Perindustrian\n40150 Shah Alam\nSelangor",
    orderedBy: null,
    contact: "Aisha Rahman · orders@acme.test",
  },
  lines: [
    {
      position: 1,
      sku: "ZEN-SC-2100-GM-VN",
      description: "ZEN 2.1L",
      detailCaption: "Goat's Milk · Vietnam",
      piecesPerCarton: 6,
      cartonsPerPallet: 52,
      totalPieces: 18,
      cartons: 3,
      pallets: 1,
      cbm: null,
      unitPrice: "220.50",
      amount: "661.50",
    },
    {
      position: 2,
      sku: "ZEN-HW-0500-LV",
      description: "H/WASH 500ML",
      detailCaption: "",
      piecesPerCarton: 24,
      cartonsPerPallet: null,
      totalPieces: 24000,
      cartons: 1000,
      pallets: null,
      cbm: null,
      unitPrice: "1420.00",
      amount: "1420000.00",
    },
  ],
  subtotal: "1420661.50",
  tax: null,
  total: "1420661.50",
  totalCbm: null,
  cbmMissing: 0,
  notes: "Please deliver to the rear gate before noon.",
};

describe("renderPurchaseOrderPdf", () => {
  it("renders a PDF", async () => {
    const bytes = await renderPurchaseOrderPdf(document, "Sent to our team.");
    expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(bytes.byteLength).toBeGreaterThan(2000);
  }, 30_000);

  it("renders a confirmed order, whose meta strip carries the expected delivery cell", async () => {
    const bytes = await renderPurchaseOrderPdf(
      { ...document, deliveryDate: "2 Oct 2026", awaitingConfirmation: false },
      "Confirmed by our team.",
    );
    expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  }, 30_000);

  it("renders an order carrying tax, and one with no notes or contact", async () => {
    const bytes = await renderPurchaseOrderPdf(
      {
        ...document,
        tax: "48.21",
        total: "1420709.71",
        notes: null,
        paymentTerms: null,
        buyer: { name: "Acme Industrial Sdn Bhd", address: null, orderedBy: null, contact: null },
      },
      "Confirmed by our team.",
    );
    expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  }, 30_000);

  it("renders an order long enough to run to a second page", async () => {
    // The line header is `fixed` and every row is `wrap={false}`, so a long
    // order must still produce a file rather than throwing on pagination.
    const lines = Array.from({ length: 40 }, (_, index) => ({
      ...document.lines[0],
      position: index + 1,
      sku: `ZEN-SC-2100-${index}`,
    }));
    const bytes = await renderPurchaseOrderPdf(
      { ...document, lines },
      "Sent to our team.",
    );
    expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(bytes.byteLength).toBeGreaterThan(3000);
  }, 30_000);
});

describe("codePieces", () => {
  it("cuts a long code into pieces that rejoin to the code", () => {
    const code = "BELLOVIA-HW-0500-HANDWASHPREMIUMLAVENDER-LV-VN";
    const pieces = codePieces(code);
    expect(pieces.join("")).toBe(code);
    expect(Math.max(...pieces.map((p) => p.length))).toBeLessThanOrEqual(12);
    expect(pieces.slice(0, 3)).toEqual(["BELLOVIA-", "HW-", "0500-"]);
  });
});
