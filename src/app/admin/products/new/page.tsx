import { createAdminClient } from "@/lib/supabase/admin";
import { ProductForm } from "@/components/admin/product-form";
import { PageHeader } from "@/components/ui/misc";

export default async function NewProduct() {
  const { data: categories } = await createAdminClient().from("categories").select("id, name, parent_id").order("sort_order");
  return (
    <div>
      <PageHeader title="Add product" description="Save the product first, then upload source files, screenshots and versions." />
      <ProductForm product={null} categories={categories ?? []} />
    </div>
  );
}
