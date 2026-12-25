import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The signed note that lets a super admin look at the shop as one buyer
 * (2026-12-25). It is never a session: the buyer's login is not touched, and
 * nothing that writes accepts it (`requireClient` refuses it).
 *
 * Two kinds, so neither can stand in for the other: a `ticket` crosses from
 * the portal host in a URL and lives a minute; a `view` is the shop host's own
 * HttpOnly cookie and lives an hour.
 *
 * No Prisma and no `env.ts` here: `src/proxy.ts` reads it on every request.
 */
export const VIEW_AS_COOKIE = "zg_view_as";
export const VIEW_AS_SECONDS = { ticket: 60, view: 60 * 60 } as const;

export type ViewAsClaim = {
  kind: keyof typeof VIEW_AS_SECONDS;
  adminId: string;
  /** The admin's `sessionVersion`: signing them out everywhere ends this too. */
  version: number;
  buyerId: string;
};

const sign = (body: string) =>
  createHmac("sha256", process.env.AUTH_SECRET ?? "").update(`view-as:${body}`).digest();

export function signViewAs(claim: ViewAsClaim, now = Date.now()): string {
  const body = Buffer.from(
    JSON.stringify({ ...claim, exp: now + VIEW_AS_SECONDS[claim.kind] * 1000 }),
  ).toString("base64url");
  return `${body}.${sign(body).toString("base64url")}`;
}

/** The claim, or null for anything forged, expired or of the other kind. */
export function verifyViewAs(
  token: string | null | undefined,
  kind: ViewAsClaim["kind"],
  now = Date.now(),
): ViewAsClaim | null {
  // Without a secret, anyone could sign.
  if (!token || !process.env.AUTH_SECRET) return null;
  const [body, signature] = token.split(".");
  if (!body || !signature) return null;
  const given = Buffer.from(signature, "base64url");
  const expected = sign(body);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const claim = JSON.parse(Buffer.from(body, "base64url").toString()) as ViewAsClaim & {
    exp: number;
  };
  return claim.kind === kind && claim.exp > now ? claim : null;
}
