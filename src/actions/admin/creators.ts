"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { audit } from "@/lib/security/audit";
import { adminFormAction, str, uuid } from "@/actions/admin/helpers";

export const adminUpdateCreatorAction = adminFormAction(async (admin, fd) => {
  const id = uuid(fd, "id");
  const mode = str(fd, "mode");
  const db = createAdminClient();

  if (mode === "verify") {
    const val = str(fd, "value") === "true";
    await db.from("profiles").update({ is_verified: val }).eq("id", id);
    await audit(admin.id, val ? "creator.verify" : "creator.unverify", "profile", id);
  } else if (mode === "feature") {
    const val = str(fd, "value") === "true";
    await db.from("profiles").update({ is_featured_creator: val }).eq("id", id);
    await audit(admin.id, val ? "creator.feature" : "creator.unfeature", "profile", id);
  } else if (mode === "suspend") {
    const val = str(fd, "value") === "true";
    await db.from("profiles").update({ creator_suspended: val }).eq("id", id);
    await audit(admin.id, val ? "creator.suspend" : "creator.unsuspend", "profile", id);
  } else if (mode === "commission") {
    const rawRate = str(fd, "commission_rate_override");
    const rate = rawRate === "" ? null : Math.max(0, Math.min(90, Number(rawRate)));
    if (rate !== null && !Number.isFinite(rate)) throw new Error("Invalid commission rate");
    await db.from("profiles").update({ commission_rate_override: rate }).eq("id", id);
    await audit(admin.id, "creator.commission_override", "profile", id, { rate });
  }

  revalidatePath("/admin/creators");
  revalidatePath("/discover");
  revalidatePath("/");
});

export const adminProcessPayoutAction = adminFormAction(async (admin, fd) => {
  const id = uuid(fd, "id");
  const status = str(fd, "status") as "approved" | "paid" | "rejected";
  if (!["approved", "paid", "rejected"].includes(status)) throw new Error("Invalid payout status");
  const reference_id = str(fd, "reference_id") || null;
  const admin_note = str(fd, "admin_note") || null;

  const db = createAdminClient();
  const { data: payout } = await db.from("creator_payouts").select("id, creator_id, amount, status").eq("id", id).single();
  if (!payout) throw new Error("Payout not found");

  await db
    .from("creator_payouts")
    .update({
      status,
      reference_id: reference_id ?? undefined,
      admin_note: admin_note ?? undefined,
      processed_by: admin.id,
      processed_at: new Date().toISOString(),
    })
    .eq("id", id);

  await audit(admin.id, `creator_payout.${status}`, "creator_payout", id, {
    creator_id: payout.creator_id,
    amount: payout.amount,
    reference_id,
  });

  revalidatePath("/admin/payouts");
  revalidatePath("/account/creator");
  revalidatePath("/account/creator/payouts");
});

export const adminReviewProductAction = adminFormAction(async (admin, fd) => {
  const id = uuid(fd, "id");
  const decision = str(fd, "decision") as "approve" | "reject";
  const reason = str(fd, "reason") || "Did not meet marketplace guidelines.";
  const db = createAdminClient();

  const { data: p } = await db.from("products").select("id, published_at").eq("id", id).single();
  if (!p) throw new Error("Product not found");

  if (decision === "approve") {
    await db
      .from("products")
      .update({
        status: "published",
        rejection_reason: null,
        published_at: p.published_at ?? new Date().toISOString(),
      })
      .eq("id", id);
    await audit(admin.id, "product.approve", "product", id);
  } else {
    await db
      .from("products")
      .update({
        status: "rejected",
        rejection_reason: reason,
      })
      .eq("id", id);
    await audit(admin.id, "product.reject", "product", id, { reason });
  }

  revalidatePath("/admin/products");
  revalidatePath("/account/creator/products");
  revalidatePath("/discover");
  revalidatePath("/products");
});
