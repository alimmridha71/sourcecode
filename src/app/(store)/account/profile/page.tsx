import { requireUser } from "@/lib/auth/session";
import { ProfileForm } from "@/components/dashboard/account-forms";
import { Card, PageHeader } from "@/components/ui/misc";

export default async function ProfilePage() {
  const user = await requireUser();
  const p = user.profile;
  return (
    <div>
      <PageHeader title="Profile Settings" />
      <Card className="p-6">
        <ProfileForm
          email={user.email}
          p={{
            full_name: p.full_name,
            phone: p.phone,
            preferred_language: p.preferred_language,
            preferred_currency: p.preferred_currency,
            billing: (p.billing_address ?? {}) as Record<string, string | null>,
          }}
        />
      </Card>
    </div>
  );
}
