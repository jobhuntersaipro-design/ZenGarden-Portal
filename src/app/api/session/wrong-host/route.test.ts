import { beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "@/generated/prisma/enums";

const getSessionUser = vi.fn();
const signOut = vi.fn();
let host = "";

vi.mock("@/lib/auth-guards", () => ({ getSessionUser }));
vi.mock("@/lib/auth", () => ({ signOut }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host }) }));
vi.mock("@/lib/env", () => ({
  env: {
    APP_URL: "https://www.example.com",
    SHOP_URL: "https://shop.example.com",
    SHOP_HOST: "shop.example.com",
  },
}));

const { GET } = await import("./route");

async function visit(on: string, role: Role | null) {
  host = on;
  getSessionUser.mockResolvedValue(role ? { id: "u1", role } : null);
  const response = await GET(new Request(`https://${on}/api/session/wrong-host`));
  return { location: response.headers.get("location"), signedOut: signOut.mock.calls.length > 0 };
}

describe("wrong-host", () => {
  beforeEach(() => signOut.mockReset());

  it("signs staff out of the shop before sending them to the portal", async () => {
    expect(await visit("shop.example.com", Role.SUPER_ADMIN)).toEqual({
      location: "https://www.example.com/",
      signedOut: true,
    });
  });

  it("signs a client out of the portal before sending them to the shop", async () => {
    expect(await visit("www.example.com", Role.CLIENT)).toEqual({
      location: "https://shop.example.com/",
      signedOut: true,
    });
  });

  // A GET that signs out: a link to it must not end a session where it belongs.
  // It still goes across, because the browser's second visit arrives signed out.
  it.each([
    ["shop.example.com", Role.CLIENT, "https://www.example.com/"],
    ["www.example.com", Role.MEMBER, "https://shop.example.com/"],
    ["shop.example.com", null, "https://www.example.com/"],
    ["www.example.com", null, "https://shop.example.com/"],
  ])("on %s leaves %s signed in and goes across", async (on, role, location) => {
    expect(await visit(on, role)).toEqual({ location, signedOut: false });
  });
});
