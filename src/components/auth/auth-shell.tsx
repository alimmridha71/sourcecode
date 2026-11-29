import type { ReactNode } from "react";
import { Card } from "@/components/ui/misc";

export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="container-page grid min-h-[70vh] place-items-center py-12">
      <Card className="w-full max-w-md p-6 sm:p-8">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle ? <p className="mb-6 mt-1 text-sm text-muted">{subtitle}</p> : <div className="mb-6" />}
        {children}
        {footer ? <div className="mt-6 border-t border-line pt-5 text-center text-sm text-muted">{footer}</div> : null}
      </Card>
    </div>
  );
}
