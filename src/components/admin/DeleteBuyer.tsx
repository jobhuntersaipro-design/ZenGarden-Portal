"use client";

import { useState } from "react";
import { toast } from "@/lib/toast";
import { deleteBuyer } from "@/actions/admin-buyers";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useUrlNavigation } from "@/hooks/useUrlNavigation";
import { deleteSummary } from "@/lib/buyer-delete-message";

/**
 * Deletes the buyer and everything under it. The sentence says what goes
 * before the button is pressed, and the dialog repeats it.
 */
export function DeleteBuyer({
  buyerId,
  name,
  contacts,
  purchaseOrders,
  shopOrders,
  shipments,
}: {
  buyerId: string;
  name: string;
  contacts: number;
  purchaseOrders: number;
  /** Placed shop orders, carts left out. */
  shopOrders: number;
  shipments: number;
}) {
  const { push } = useUrlNavigation();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [pending, setPending] = useState(false);

  const summary = deleteSummary(name, { contacts, purchaseOrders, shopOrders, shipments });

  // One close path, called from both Cancel and `onOpenChange` (Escape,
  // overlay click, the built-in X): Cancel used to call `setOpen(false)`
  // directly, which skipped the `setTyped("")` cleanup that only lived in
  // `onOpenChange`. That let a typed name survive a Cancel and reopen,
  // enabling Delete with nothing re-typed — the opposite of what typing the
  // name is for.
  const close = () => {
    setOpen(false);
    setTyped("");
  };

  // Case-insensitive and trimmed, the same rule the action applies — a dialog
  // that enables on something the server then rejects is a worse experience
  // than one that never enabled.
  const matches = typed.trim().toLowerCase() === name.trim().toLowerCase();

  return (
    <section className="rounded-lg border border-hairline bg-canvas p-lg">
      <p className="font-mono text-[length:var(--text-eyebrow)] text-ink-tertiary">
        Danger zone
      </p>
      <div className="mt-xs flex flex-wrap items-center justify-between gap-md">
        <p className="min-w-0 flex-1 text-[length:var(--text-body-sm)] text-ink-secondary">
          {summary}
        </p>
        <Button
          variant="secondary"
          // `bg-destructive` is the real token (`--color-destructive` →
          // `--color-accent-red`). There is no `brand-red`.
          className="bg-destructive text-canvas hover:bg-destructive/90"
          onClick={() => setOpen(true)}
        >
          Delete buyer
        </Button>
      </div>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (next) setOpen(true);
          else close();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {name}?</DialogTitle>
            <DialogDescription>
              {`${summary} Type the buyer's name to confirm. This cannot be undone.`}
            </DialogDescription>
          </DialogHeader>
          <Input
            aria-label="Type the buyer's name to confirm"
            placeholder={name}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
          <DialogFooter>
            <Button variant="secondary" onClick={close}>
              Cancel
            </Button>
            <Button
              disabled={!matches}
              pending={pending}
              onClick={async () => {
                setPending(true);
                try {
                  const result = await deleteBuyer(buyerId, typed);
                  if (!result.success) {
                    toast.error(result.error);
                    return;
                  }
                  close();
                  toast.success(`${name} deleted.`);
                  push("/admin/buyers");
                } catch {
                  // An unguarded await here is what left the avatar picker
                  // permanently disabled on 2026-09-08 — the same trap,
                  // guarded the same way.
                  toast.error("We couldn't reach the server. Try again.");
                } finally {
                  setPending(false);
                }
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

