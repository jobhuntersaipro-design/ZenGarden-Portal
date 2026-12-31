import { describe, expect, it } from "vitest";
import { deleteSummary } from "@/lib/buyer-delete-message";

const none = { contacts: 0, purchaseOrders: 0, shopOrders: 0, shipments: 0 };

describe("deleteSummary", () => {
  it("says there is nothing to lose for a bare buyer", () => {
    expect(deleteSummary("Acme", none)).toBe("This removes Acme. There are no orders to lose.");
  });

  it("names one thing without a list", () => {
    expect(deleteSummary("Acme", { ...none, contacts: 1 })).toBe(
      "This removes Acme and its 1 shop contact.",
    );
  });

  it("lists everything it takes, plural where it is", () => {
    expect(
      deleteSummary("Acme", { contacts: 2, purchaseOrders: 14, shopOrders: 1, shipments: 3 }),
    ).toBe("This removes Acme and its 2 shop contacts, 14 purchase orders, 1 shop order and 3 shipments.");
  });
});
