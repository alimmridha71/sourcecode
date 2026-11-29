"use client";

import { useEffect } from "react";
import { clearGuestCartAction } from "@/actions/cart";

/** After a verified guest purchase, empties the guest cart cookie (server action). */
export function ClearGuestCart() {
  useEffect(() => {
    void clearGuestCartAction();
  }, []);
  return null;
}
