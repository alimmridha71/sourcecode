import Link from "next/link";
import { Pencil, Trash2 } from "lucide-react";
import { ConfirmSubmit } from "@/components/ui/submit-button";

/**
 * Standard admin row actions: an Edit/View link and a confirmed Delete button.
 * The delete form posts the row id (and any extra hidden fields) to a server action.
 */
export function RowActions({
  editHref,
  editLabel = "Edit",
  deleteAction,
  id,
  idField = "id",
  confirm,
  deleteLabel = "Delete",
  hidden,
}: {
  editHref?: string;
  editLabel?: string;
  deleteAction?: (fd: FormData) => Promise<void>;
  id?: string;
  idField?: string;
  confirm?: string;
  deleteLabel?: string;
  hidden?: Record<string, string>;
}) {
  return (
    <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
      {editHref ? (
        <Link href={editHref} className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold hover:bg-brand-50">
          <Pencil className="size-3.5" aria-hidden /> {editLabel}
        </Link>
      ) : null}
      {deleteAction && id ? (
        <form action={deleteAction}>
          <input type="hidden" name={idField} value={id} />
          {Object.entries(hidden ?? {}).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
          <ConfirmSubmit
            message={confirm ?? "Delete this item? This cannot be undone."}
            variant="ghost"
            size="sm"
            className="h-8 border border-red-200 px-2.5 text-xs text-danger hover:bg-red-50"
          >
            <Trash2 className="size-3.5" aria-hidden /> {deleteLabel}
          </ConfirmSubmit>
        </form>
      ) : null}
    </div>
  );
}
