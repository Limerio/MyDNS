import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNoticeStore } from "@/stores/notice";

export const ErrorNotice = () => {
  const error = useNoticeStore((s) => s.error);
  const clear = useNoticeStore((s) => s.clear);
  if (!error) return null;

  return (
    <div
      role="alert"
      className="sticky top-16 z-40 mb-4 flex items-center justify-between gap-4 rounded-md border border-destructive bg-background px-4 py-2 text-sm text-destructive"
    >
      <p>{error}</p>
      <Button variant="ghost" size="icon" onClick={clear} aria-label="Fermer le message">
        <X className="size-4" />
      </Button>
    </div>
  );
};
