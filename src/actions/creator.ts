"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSessionUser, requireUser } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/data/settings";
import { slugify } from "@/lib/utils";
import {
  creatorOnboardingSchema,
  creatorPayoutRequestSchema,
  creatorProductSchema,
  formToObject,
  supportCheckoutSchema,
  zodFieldErrors,
  type ActionState,
} from "@/lib/validation/schemas";
import {
  deleteObject,
  headObject,
  imageStorageAvailable,
  publicAssetUrl,
  readObjectHead,
  signedUploadUrl,
  storageMode,
} from "@/lib/cloudflare/r2";
import { MAX_BINDING_UPLOAD_BYTES, sanitizeFileName, sniffMatchesExtension, validateUpload, type UploadKind } from "@/lib/cloudflare/files";
import { audit } from "@/lib/security/audit";
import { startPayment } from "@/lib/payments/service";
import { PaymentError } from "@/lib/payments/types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function saveCreatorOnboardingAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser("/account/creator");
  const raw = formToObject(fd);
  const parsed = creatorOnboardingSchema.safeParse(raw);
  if (!parsed.success) {
    return { error: "Please fix the highlighted fields.", fieldErrors: zodFieldErrors(parsed.error) };
  }

  const d = parsed.data;
  const db = createAdminClient();

  if (d.account_type === "creator" && d.username) {
    const { data: existing } = await db
      .from("profiles")
      .select("id")
      .ilike("username", d.username)
      .neq("id", user.id)
      .maybeSingle();
    if (existing) {
      return {
        error: "That username is already taken.",
        fieldErrors: { username: ["Username is already taken. Try another one."] },
      };
    }
  }

  const social_links = {
    website: d.website_url,
    facebook: d.facebook_url,
    youtube: d.youtube_url,
    github: d.github_url,
  };

  const { error } = await db
    .from("profiles")
    .update({
      account_type: d.account_type,
      full_name: d.full_name,
      username: d.account_type === "creator" ? d.username : user.profile.username,
      bio: d.bio,
      creator_category: d.creator_category,
      support_price: d.support_price,
      avatar_url: d.avatar_url ?? user.profile.avatar_url,
      cover_url: d.cover_url ?? user.profile.cover_url,
      social_links,
      onboarding_completed: true,
    })
    .eq("id", user.id);

  if (error) {
    if (error.code === "23505") {
      return { error: "That username is already taken.", fieldErrors: { username: ["Username is already taken."] } };
    }
    return { error: error.message };
  }

  await audit(user.id, "creator.onboarding_saved", "profile", user.id, { account_type: d.account_type, username: d.username });
  revalidatePath("/", "layout");
  revalidatePath("/discover");
  revalidatePath("/account/creator");
  if (d.username) revalidatePath(`/c/${d.username}`);
  return {
    ok: true,
    message: d.account_type === "creator" ? "Your creator page is live! You can now upload digital products and receive support." : "Profile updated as Member Account.",
  };
}

export async function saveCreatorProductAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser("/account/creator/products");
  if (user.profile.account_type !== "creator" || user.profile.creator_suspended) {
    return { error: "Activate your Creator Account first to upload digital products." };
  }

  const id = String(fd.get("id") ?? "").trim() || null;
  const raw = formToObject(fd);
  if (!raw.slug && typeof raw.title === "string") raw.slug = slugify(raw.title);

  const parsed = creatorProductSchema.safeParse(raw);
  if (!parsed.success) {
    return { error: "Please fix the highlighted fields.", fieldErrors: zodFieldErrors(parsed.error) };
  }

  const { submit_for_review, ...p } = parsed.data;
  const settings = await getSettings();
  const db = createAdminClient();

  let targetStatus: "draft" | "pending_review" | "published" = "draft";
  if (submit_for_review) {
    targetStatus = settings.creator.auto_approve_products ? "published" : "pending_review";
  }

  if (id) {
    if (!UUID.test(id)) return { error: "Invalid product ID." };
    const { data: existing } = await db
      .from("products")
      .select("id, created_by, status, published_at, current_version")
      .eq("id", id)
      .maybeSingle();

    if (!existing || existing.created_by !== user.id) {
      return { error: "Product not found or you do not have permission to edit it." };
    }

    const published_at =
      targetStatus === "published" && !existing.published_at ? new Date().toISOString() : existing.published_at;

    const { error } = await db
      .from("products")
      .update({
        ...p,
        status: targetStatus,
        rejection_reason: null,
        published_at,
      })
      .eq("id", id)
      .eq("created_by", user.id);

    if (error) {
      if (error.code === "23505") return { error: "That product slug is already in use.", fieldErrors: { slug: ["Choose a unique slug."] } };
      return { error: error.message };
    }

    if (existing.current_version !== p.current_version) {
      await db.from("product_versions").update({ is_current: false }).eq("product_id", id);
      await db
        .from("product_versions")
        .upsert({ product_id: id, version: p.current_version, is_current: true, created_by: user.id }, { onConflict: "product_id,version" });
    }

    await audit(user.id, "creator.product_update", "product", id, { status: targetStatus });
    revalidatePath("/", "layout");
    revalidatePath("/account/creator/products");
    revalidatePath(`/account/creator/products/${id}`);
    return {
      ok: true,
      message:
        targetStatus === "published"
          ? "Product updated and published!"
          : targetStatus === "pending_review"
            ? "Product submitted for admin review."
            : "Product saved as draft.",
    };
  }

  const { data, error } = await db
    .from("products")
    .insert({
      ...p,
      status: targetStatus,
      created_by: user.id,
      published_at: targetStatus === "published" ? new Date().toISOString() : null,
    })
    .select("id")
    .single();

  if (error || !data) {
    if (error?.code === "23505") return { error: "That product slug is already in use.", fieldErrors: { slug: ["Choose a unique slug."] } };
    return { error: error?.message ?? "Could not create product." };
  }

  await db
    .from("product_versions")
    .insert({ product_id: data.id, version: p.current_version, changelog: "Initial release.", is_current: true, created_by: user.id });

  await audit(user.id, "creator.product_create", "product", data.id, { title: p.title, status: targetStatus });
  revalidatePath("/", "layout");
  revalidatePath("/account/creator/products");
  redirect(`/account/creator/products/${data.id}?created=1`);
}

type CreatorUploadRequest = { productId: string; fileName: string; size: number; kind: Exclude<UploadKind, "attachment"> };

export async function createCreatorUploadUrlAction(
  req: CreatorUploadRequest,
): Promise<{ ok: true; url: string; key: string; contentType: string } | { ok: false; error: string }> {
  const user = await requireUser("/account/creator/products");
  if (user.profile.account_type !== "creator" || user.profile.creator_suspended) {
    return { ok: false, error: "Creator account required." };
  }
  if (!storageMode()) return { ok: false, error: "File storage (Cloudflare R2) is not configured." };
  if (req.kind === "image" && !imageStorageAvailable()) return { ok: false, error: "Image storage is not configured." };
  if (!UUID.test(req.productId)) return { ok: false, error: "Invalid product." };

  const v = validateUpload(req.kind, req.fileName, Number(req.size));
  if (!v.ok) return { ok: false, error: v.error };
  if (storageMode() === "binding" && Number(req.size) > MAX_BINDING_UPLOAD_BYTES) {
    return { ok: false, error: "Files over 95 MB cannot be uploaded through the site." };
  }

  const db = createAdminClient();
  const { data: product } = await db.from("products").select("id, slug, created_by").eq("id", req.productId).maybeSingle();
  if (!product || product.created_by !== user.id) return { ok: false, error: "Product not found." };

  const safe = sanitizeFileName(req.fileName);
  const key =
    req.kind === "source"
      ? `products/${product.id}/${crypto.randomUUID()}/${safe}`
      : `images/${product.slug}/${crypto.randomUUID()}-${safe}`;

  const url = await signedUploadUrl({
    key,
    contentType: v.mime,
    contentLength: Number(req.size),
    bucket: req.kind === "image" ? "public" : "private",
    endpoint: "/api/creator/upload",
  });
  return { ok: true, url, key, contentType: v.mime };
}

export async function registerCreatorUploadAction(
  req: CreatorUploadRequest & { key: string; replaceExisting?: boolean; asThumbnail?: boolean },
): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser("/account/creator/products");
  if (!UUID.test(req.productId)) return { ok: false, error: "Invalid product." };
  const v = validateUpload(req.kind, req.fileName, Number(req.size));
  if (!v.ok) return { ok: false, error: v.error };

  const expectedPrefix = req.kind === "source" ? `products/${req.productId}/` : "images/";
  if (!req.key.startsWith(expectedPrefix) || req.key.includes("..")) return { ok: false, error: "Invalid storage key." };

  const db = createAdminClient();
  const { data: product } = await db.from("products").select("id, created_by").eq("id", req.productId).maybeSingle();
  if (!product || product.created_by !== user.id) return { ok: false, error: "Product not found." };

  const head = await headObject(req.key, req.kind === "image" ? "public" : "private");
  if (!head || head.size !== Number(req.size)) return { ok: false, error: "Upload not found or size mismatch. Please retry." };

  if (req.kind === "source") {
    const bytes = await readObjectHead(req.key);
    if (!sniffMatchesExtension(v.ext, bytes)) {
      await deleteObject(req.key);
      return { ok: false, error: `The file content doesn't match its .${v.ext} extension.` };
    }
    if (req.replaceExisting) {
      await db.from("product_files").update({ is_active: false }).eq("product_id", req.productId);
    }
    const { error } = await db.from("product_files").insert({
      product_id: req.productId,
      storage_key: req.key,
      file_name: sanitizeFileName(req.fileName),
      file_ext: v.ext,
      file_size: head.size,
      mime_type: v.mime,
      uploaded_by: user.id,
    });
    if (error) return { ok: false, error: error.message };
  } else {
    const url = publicAssetUrl(req.key);
    if (req.asThumbnail) {
      await db.from("products").update({ thumbnail_url: url }).eq("id", req.productId);
    } else {
      const { count } = await db.from("product_images").select("id", { count: "exact", head: true }).eq("product_id", req.productId);
      await db.from("product_images").insert({ product_id: req.productId, url, sort_order: count ?? 0 });
    }
  }

  revalidatePath(`/account/creator/products/${req.productId}`);
  return { ok: true };
}

export async function requestCreatorPayoutAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser("/account/creator/payouts");
  const parsed = creatorPayoutRequestSchema.safeParse(formToObject(fd));
  if (!parsed.success) {
    return { error: "Please fix the highlighted fields.", fieldErrors: zodFieldErrors(parsed.error) };
  }

  const d = parsed.data;
  const db = createAdminClient();
  const { error } = await db.rpc("request_creator_payout", {
    p_creator: user.id,
    p_amount: d.amount,
    p_method: d.method,
    p_account_number: d.account_number,
    p_details: {
      account_name: d.account_name,
      bank_name: d.bank_name,
      branch_name: d.branch_name,
    },
  });

  if (error) {
    if (error.message.includes("below_minimum_payout")) {
      const settings = await getSettings();
      return { error: `Minimum withdrawal amount is ৳${settings.creator.min_payout_bdt}.` };
    }
    if (error.message.includes("insufficient_balance")) {
      return { error: "Insufficient available balance for this withdrawal." };
    }
    if (error.message.includes("creator_not_active")) {
      return { error: "Your creator account is not active." };
    }
    return { error: error.message };
  }

  await audit(user.id, "creator.payout_requested", "creator_payout", user.id, { amount: d.amount, method: d.method });
  revalidatePath("/account/creator");
  revalidatePath("/account/creator/payouts");
  revalidatePath("/admin/payouts");
  return { ok: true, message: "Withdrawal request submitted! Admin will process it shortly." };
}

export async function createSupportCheckoutAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const raw = formToObject(fd);
  const parsed = supportCheckoutSchema.safeParse(raw);
  if (!parsed.success) {
    return { error: "Please fill in all required fields.", fieldErrors: zodFieldErrors(parsed.error) };
  }

  const settings = await getSettings();
  if (!settings.creator.allow_support_tips) {
    return { error: "Creator support tips are currently disabled." };
  }

  const d = parsed.data;
  const db = createAdminClient();
  const { data: creator } = await db
    .from("profiles")
    .select("id, username, full_name, support_price, account_type, status, creator_suspended")
    .eq("id", d.creator_id)
    .maybeSingle();

  if (!creator || creator.account_type !== "creator" || creator.status !== "active" || creator.creator_suspended) {
    return { error: "Creator is not available to receive support." };
  }

  const sessionUser = await getSessionUser();
  const unitPrice = Number(creator.support_price ?? 50);
  const total = Math.round(unitPrice * d.units * 100) / 100;

  const { data: existingOrder } = await db
    .from("orders")
    .select("id, status")
    .eq("idempotency_key", d.idempotency_key)
    .maybeSingle();

  let orderId = existingOrder?.id;
  if (!orderId) {
    const { data: newOrder, error: orderErr } = await db
      .from("orders")
      .insert({
        user_id: sessionUser?.id ?? null,
        kind: "support",
        creator_id: creator.id,
        support_units: d.units,
        supporter_name: d.supporter_name,
        supporter_message: d.supporter_message,
        customer_name: d.supporter_name,
        customer_email: d.supporter_email,
        customer_phone: d.supporter_phone,
        currency: "BDT",
        subtotal: total,
        total,
        payment_method: d.payment_method,
        idempotency_key: d.idempotency_key,
      })
      .select("id")
      .single();

    if (orderErr || !newOrder) {
      return { error: orderErr?.message ?? "Could not create support order." };
    }
    orderId = newOrder.id;
  }

  try {
    const redirectUrl = await startPayment(orderId);
    redirect(redirectUrl);
  } catch (err) {
    if (err instanceof PaymentError) return { error: err.message };
    throw err;
  }
}
