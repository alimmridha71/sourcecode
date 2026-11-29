import { requireUser } from "@/lib/auth/session";
import { DeleteAccountForm, PasswordForm } from "@/components/dashboard/account-forms";
import { Alert, Card, PageHeader } from "@/components/ui/misc";
import { formatDate } from "@/lib/utils";

export default async function SecurityPage() {
  const user = await requireUser();
  return (
    <div className="space-y-6">
      <PageHeader title="Security Settings" />
      <Card className="p-6">
        <h2 className="mb-4 font-semibold">Change password</h2>
        <PasswordForm />
      </Card>
      <Card className="p-6">
        <h2 className="mb-1 font-semibold">Delete account</h2>
        <p className="mb-4 text-sm text-muted">We&apos;ll remove your personal data. Invoices and order records may be kept where the law requires it. Your downloads stop working once the account is deleted.</p>
        {user.profile.deletion_requested_at ? (
          <Alert tone="warning">Deletion requested on {formatDate(user.profile.deletion_requested_at)}. Contact support to cancel.</Alert>
        ) : (
          <DeleteAccountForm />
        )}
      </Card>
    </div>
  );
}
