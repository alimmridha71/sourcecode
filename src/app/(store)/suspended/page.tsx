import { logoutAction } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/misc";

export default function SuspendedPage() {
  return (
    <div className="container-page py-16">
      <Card className="mx-auto max-w-lg p-8 text-center">
        <h1 className="text-2xl font-bold">Account suspended</h1>
        <p className="mt-2 text-muted">Your account has been suspended. If you believe this is a mistake, please contact support by email.</p>
        <form action={logoutAction} className="mt-6">
          <Button variant="outline">Log out</Button>
        </form>
      </Card>
    </div>
  );
}
