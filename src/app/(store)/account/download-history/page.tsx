import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { EmptyState, PageHeader, Table } from "@/components/ui/misc";
import { formatDate } from "@/lib/utils";

export default async function DownloadHistoryPage() {
  const user = await requireUser();
  const supabase = await createClient();
  const { data } = await supabase
    .from("download_logs")
    .select("id, created_at, access_type, ip, products(title), product_files(file_name)")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(200);
  return (
    <div>
      <PageHeader title="Download History" description="Your last 200 downloads." />
      {data?.length ? (
        <Table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Product</th>
              <th>File</th>
              <th>Access</th>
              <th>IP</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.id}>
                <td>{formatDate(d.created_at, true)}</td>
                <td>{d.products?.title ?? "—"}</td>
                <td className="font-mono text-xs">{d.product_files?.file_name ?? "—"}</td>
                <td className="capitalize">{d.access_type.replace("_", " ")}</td>
                <td className="font-mono text-xs">{d.ip}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : (
        <EmptyState title="No downloads yet" />
      )}
    </div>
  );
}
