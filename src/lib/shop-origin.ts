import { env } from "@/lib/env";

/** The shop's origin, or null on a deployment with one host and so no shop. */
export const shopOrigin = () =>
  env.SHOP_URL ?? (env.SHOP_HOST ? `https://${env.SHOP_HOST}` : null);
