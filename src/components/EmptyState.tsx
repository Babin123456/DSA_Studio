import type { ReactNode } from "react";

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card px-5 py-10 sm:px-8 sm:py-14 min-h-48 text-center">
      <h3 className="text-fluid-base font-semibold text-foreground">{title}</h3>
      {description && (
        <p className="mt-2 max-w-md text-fluid-sm leading-relaxed text-muted-foreground">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
