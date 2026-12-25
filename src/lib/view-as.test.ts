import { beforeEach, describe, expect, it, vi } from "vitest";

const user = vi.fn();
const buyer = vi.fn();
vi.mock("@/lib/prisma", () => ({
  prisma: { user: { findUnique: user }, buyer: { findUnique: buyer } },
}));

const { resolveViewAs } = await import("@/lib/view-as");
const claim = { kind: "view", adminId: "a1", version: 3, buyerId: "b1" } as const;
const admin = { role: "SUPER_ADMIN", disabledAt: null, sessionVersion: 3 };

beforeEach(() => buyer.mockResolvedValue({ id: "b1", name: "Acme", market: "Mydin" }));

describe("resolveViewAs", () => {
  it("names the buyer while the signer is still a super admin", async () => {
    user.mockResolvedValue(admin);
    expect(await resolveViewAs(claim)).toEqual({ buyerId: "b1", buyerName: "Acme", market: "Mydin" });
  });

  it.each([
    ["demoted", { ...admin, role: "MEMBER" }],
    ["disabled", { ...admin, disabledAt: new Date() }],
    ["signed out everywhere", { ...admin, sessionVersion: 4 }],
    ["deleted", null],
  ])("ends for an admin who was %s", async (_name, row) => {
    user.mockResolvedValue(row);
    expect(await resolveViewAs(claim)).toBeNull();
  });
});
