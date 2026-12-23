import { useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useNoticeStore } from "@/stores/notice";

export const ErrorNotice = () => {
  const error = useNoticeStore((s) => s.error);
  const clear = useNoticeStore((s) => s.clear);
  const [shown, setShown] = useState(error);
  if (error && error !== shown) setShown(error);

  return (
    <div
      className={cn(
        "sticky top-16 z-40 grid transition-[grid-template-rows,opacity] duration-250 ease-out motion-reduce:transition-opacity",
        error ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
      )}
      onTransitionEnd={(event) => {
        if (!error && event.target === event.currentTarget) setShown(null);
      }}
    >
      <div className="overflow-hidden" inert={!error}>
        {shown && (
          <div
            role="alert"
            className="mb-4 flex items-center justify-between gap-4 rounded-md border border-destructive bg-background px-4 py-2 text-sm text-destructive"
          >
            <p>{shown}</p>
            <Button variant="ghost" size="icon" onClick={clear} aria-label="Fermer le message">
              <X className="size-4" />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};
