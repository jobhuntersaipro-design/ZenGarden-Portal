import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { signViewAs, verifyViewAs, type ViewAsClaim } from "@/lib/view-as-token";

const claim: ViewAsClaim = { kind: "view", adminId: "a1", version: 2, buyerId: "b1" };
const NOW = 1_800_000_000_000;

beforeAll(() => vi.stubEnv("AUTH_SECRET", "test-secret"));
afterAll(() => vi.unstubAllEnvs());

describe("the view-as token", () => {
  it("reads back what it signed", () => {
    expect(verifyViewAs(signViewAs(claim, NOW), "view", NOW)).toMatchObject(claim);
  });

  it("ends: a ticket after a minute, a view after an hour", () => {
    const ticket = signViewAs({ ...claim, kind: "ticket" }, NOW);
    expect(verifyViewAs(ticket, "ticket", NOW + 59_000)).not.toBeNull();
    expect(verifyViewAs(ticket, "ticket", NOW + 60_000)).toBeNull();
    expect(verifyViewAs(signViewAs(claim, NOW), "view", NOW + 3_600_000)).toBeNull();
  });

  it("never lets the URL's ticket stand in for the cookie", () => {
    expect(verifyViewAs(signViewAs({ ...claim, kind: "ticket" }, NOW), "view", NOW)).toBeNull();
  });

  it("refuses another buyer swapped into a signed token, another secret, and junk", () => {
    const [, signature] = signViewAs(claim, NOW).split(".");
    const forged = Buffer.from(JSON.stringify({ ...claim, buyerId: "b2", exp: NOW + 9e9 })).toString("base64url");
    expect(verifyViewAs(`${forged}.${signature}`, "view", NOW)).toBeNull();
    const token = signViewAs(claim, NOW);
    vi.stubEnv("AUTH_SECRET", "other");
    expect(verifyViewAs(token, "view", NOW)).toBeNull();
    vi.stubEnv("AUTH_SECRET", "");
    expect(verifyViewAs(signViewAs(claim, NOW), "view", NOW)).toBeNull();
    vi.stubEnv("AUTH_SECRET", "test-secret");
    for (const junk of [null, "", "x", "a.b", "a.b.c"]) expect(verifyViewAs(junk, "view", NOW)).toBeNull();
  });
});
