import { useState, type TransitionEvent } from "react";
import { TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useNoticeStore } from "@/stores/notice";

const useFadingError = () => {
  const error = useNoticeStore((s) => s.error);
  const [shown, setShown] = useState(error);
  if (error && error !== shown) setShown(error);

  const onTransitionEnd = (event: TransitionEvent) => {
    if (!error && event.target === event.currentTarget) setShown(null);
  };
  return { open: error !== null, shown, onTransitionEnd };
};

const CloseButton = () => {
  const clear = useNoticeStore((s) => s.clear);
  return (
    <Button variant="ghost" size="icon" onClick={clear} aria-label="Fermer le message">
      <X />
    </Button>
  );
};

export const ErrorNotice = () => {
  const { open, shown, onTransitionEnd } = useFadingError();

  return (
    <div
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-250 ease-out motion-reduce:transition-opacity",
        open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
      )}
      onTransitionEnd={onTransitionEnd}
    >
      <div className="overflow-hidden" inert={!open}>
        {shown && (
          <div
            role="alert"
            className="flex items-center gap-2 py-4 text-left text-sm font-semibold text-destructive"
          >
            <TriangleAlert className="size-4 shrink-0" />
            <p className="flex-1">{shown}</p>
            <CloseButton />
          </div>
        )}
      </div>
    </div>
  );
};

export const ErrorToast = () => {
  const { open, shown, onTransitionEnd } = useFadingError();
  if (!shown) return null;

  return (
    <div
      role="alert"
      inert={!open}
      onTransitionEnd={onTransitionEnd}
      className={cn(
        "event-surface fixed top-22 right-4 z-40 flex w-[calc(100%-2rem)] max-w-90 items-center gap-4 py-4 pr-4 pl-6 transition-opacity duration-200 motion-safe:animate-event xl:right-16",
        !open && "opacity-0",
      )}
    >
      <TriangleAlert className="size-7 shrink-0 text-destructive" />
      <div className="min-w-0 flex-1">
        <p className="event-title text-[1.375rem]/6.5 text-destructive">Action échouée</p>
        <p className="font-event-text text-sm wrap-break-word text-muted-foreground">{shown}</p>
      </div>
      <CloseButton />
    </div>
  );
};
