import * as React from "react";
import { cn } from "@/lib/utils";

function Skeleton({ className, ...props }: React.ComponentProps<"span">) {
  return <span className={cn("block animate-pulse rounded-md bg-foreground/10", className)} aria-hidden {...props} />;
}

/** Stand-in rows. `className` must give each row the height of the real one. */
function SkeletonRows({ count, className }: { count: number; className: string }) {
  return Array.from({ length: count }, (_, i) => (
    <div key={i} className={cn("flex items-center", className)} aria-hidden>
      <Skeleton className="h-3 w-2/5" />
    </div>
  ));
}

export { Skeleton, SkeletonRows };
