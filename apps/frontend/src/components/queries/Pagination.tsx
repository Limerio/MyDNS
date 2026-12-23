import { Button } from "@/components/ui/button";

interface PaginationProps {
  page: number;
  totalPages: number | undefined;
  onChange: (page: number) => void;
}

export const Pagination = ({ page, totalPages, onChange }: PaginationProps) => {
  return (
    <div className="mt-4 flex items-center justify-between">
      <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        Précédent
      </Button>
      <span className="min-w-24 text-sm text-muted-foreground">
        Page {page} / {totalPages ?? "–"}
      </span>
      <Button
        variant="outline"
        size="sm"
        disabled={page >= (totalPages ?? 1)}
        onClick={() => onChange(page + 1)}
      >
        Suivant
      </Button>
    </div>
  );
};
