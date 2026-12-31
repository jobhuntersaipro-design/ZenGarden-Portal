/**
 * What deleting a buyer takes with it, as one sentence, with no `prisma` or
 * `"use server"` import, so the danger zone and its dialog say the same thing.
 */
export function deleteSummary(
  name: string,
  counts: { contacts: number; purchaseOrders: number; shopOrders: number; shipments: number },
): string {
  const n = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;
  const parts = [
    counts.contacts > 0 && n(counts.contacts, "shop contact"),
    counts.purchaseOrders > 0 && n(counts.purchaseOrders, "purchase order"),
    counts.shopOrders > 0 && n(counts.shopOrders, "shop order"),
    counts.shipments > 0 && n(counts.shipments, "shipment"),
  ].filter((part): part is string => Boolean(part));
  if (parts.length === 0) return `This removes ${name}. There are no orders to lose.`;
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
  return `This removes ${name} and its ${list}.`;
}
