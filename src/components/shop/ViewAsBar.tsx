"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Eye } from "lucide-react";

/**
 * The shop's top bar while a super admin is viewing it as a buyer
 * (2026-12-25), in place of `ShopUtilityBar` and on the phone as well.
 */
export function ViewAsBar({ buyerName }: { buyerName: string }) {
  const router = useRouter();
  // Opening a second buyer changes what every open shop tab is viewing, and a
  // layout is not re-read on a link. Coming back to a tab re-reads it, so this
  // bar never names one buyer over another's prices.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [router]);

  return (
    <div role="status" className="bg-surface-viewing text-ink">
      <div className="mx-auto flex max-w-page items-center justify-between gap-md px-md text-[length:var(--text-body-sm)] sm:px-lg">
        <p className="flex min-w-0 items-center gap-xs py-xs">
          <Eye className="size-4 shrink-0" aria-hidden />
          <span className="min-w-0 break-words">
            You are viewing as <span className="font-semibold">{buyerName}</span>
          </span>
        </p>
        {/* A plain anchor: the route clears a cookie and leaves this host. */}
        <a
          href="/api/shop/view-as/stop"
          className="inline-flex min-h-11 shrink-0 items-center font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          Stop viewing
        </a>
      </div>
    </div>
  );
}
