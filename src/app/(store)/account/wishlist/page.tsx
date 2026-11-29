import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { ProductGrid } from "@/components/products/product-card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { CARD_FIELDS, type ProductCardData } from "@/lib/data/catalog";
import { getSettings } from "@/lib/data/settings";
import { getDisplayCurrency } from "@/lib/i18n";

export default async function WishlistPage() {
  const user = await requireUser();
  const supabase = await createClient();
  const { data } = await supabase.from("wishlists").select(`created_at, products(${CARD_FIELDS})`).eq("user_id", user.id).order("created_at", { ascending: false });
  const [settings, currency] = await Promise.all([getSettings(), getDisplayCurrency()]);
  const products = (data ?? []).map((w) => w.products).filter(Boolean) as unknown as ProductCardData[];
  return (
    <div>
      <PageHeader title="Wishlist" />
      {products.length ? (
        <ProductGrid products={products} currency={currency} usdRate={settings.currency.usd_rate} cols={3} />
      ) : (
        <EmptyState title="Your wishlist is empty" description="Tap the heart on a product page to save it here." action={<Link href="/products" className="font-semibold text-brand-700">Browse products</Link>} />
      )}
    </div>
  );
}
