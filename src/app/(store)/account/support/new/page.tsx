import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { TicketForm } from "@/components/dashboard/account-forms";
import { Card, PageHeader } from "@/components/ui/misc";

export default async function NewTicketPage() {
  const user = await requireUser();
  const supabase = await createClient();
  const { data: orders } = await supabase.from("orders").select("id, order_number").eq("user_id", user.id).order("created_at", { ascending: false }).limit(50);
  return (
    <div>
      <PageHeader title="Open a support ticket" />
      <Card className="p-6">
        <TicketForm orders={orders ?? []} />
      </Card>
    </div>
  );
}
