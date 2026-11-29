import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { AdminForm } from "@/components/admin/simple-forms";
import { PlanFields } from "@/components/admin/plan-fields";
import { Alert, Card, PageHeader } from "@/components/ui/misc";
import { savePlanAction } from "@/actions/admin/catalog-extras";

export const dynamic = "force-dynamic";

export default async function PlanEditor({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const { id } = await params;
  const { created } = await searchParams;
  const db = createAdminClient();
  const { data: products } = await db.from("products").select("id, title, membership_eligible").neq("status", "archived").order("title");
  let plan = undefined;
  if (id !== "new") {
    if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
    const { data } = await db.from("membership_plans").select("*, membership_products(product_id)").eq("id", id).maybeSingle();
    if (!data) notFound();
    plan = data;
  }
  return (
    <div>
      <PageHeader title={plan ? `Edit ${plan.name}` : "New membership plan"} description="Membership never grants access to every product automatically — only membership-eligible or explicitly included products." />
      {created ? <Alert tone="success" className="mb-4">Plan created.</Alert> : null}
      <Card className="p-5">
        <AdminForm action={savePlanAction} submitLabel={plan ? "Save plan" : "Create plan"}>
          <PlanFields plan={plan} products={products ?? []} />
        </AdminForm>
      </Card>
    </div>
  );
}
