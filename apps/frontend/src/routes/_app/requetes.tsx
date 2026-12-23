import type { QueryAction } from "@mydns/shared";
import { useLayoutEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Download, Search, Trash2 } from "lucide-react";
import { OptionSelect } from "@/components/OptionSelect";
import { useAppForm } from "@/components/form/useAppForm";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Card, CardContent, CardHeader, CardTitle, CardOverlay } from "@/components/ui/card";
import { SkeletonRows } from "@/components/ui/skeleton";
import { ActionBadge } from "@/components/queries/ActionBadge";
import { Pagination } from "@/components/queries/Pagination";
import { exportQueryLogMutation, purgeQueryLogMutation, queryLogQuery } from "@/api/queryLog";
import { cn, formatDate } from "@/lib/utils";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { useScrollTop } from "@/lib/useScrollTop";

const COLUMNS =
  "md:grid-cols-[minmax(9.5rem,1fr)_3fr_minmax(7.25rem,1fr)_minmax(4.5rem,1fr)_4.5rem]";
const ACTIONS = [
  { value: "all", label: "Toutes les actions" },
  { value: "allowed", label: "Autorisées" },
  { value: "blocked", label: "Bloquées" },
  { value: "cached", label: "Cache" },
] as const;
const ROW_HEIGHT = { phone: 64, wide: 40 };
const ROW_CLASS = "h-16 border-b border-border/30 md:h-10";

const QueriesPage = () => {
  "use no memo";

  const [page, setPage] = useState(1);
  const [domain, setDomain] = useState("");
  const [action, setAction] = useState<QueryAction | "">("");
  const parentRef = useRef<HTMLDivElement>(null);

  const { data, isPlaceholderData } = useQuery(queryLogQuery({ page, domain, action }));
  useScrollTop(parentRef, `${page} ${domain} ${action}`, isPlaceholderData);

  const rowHeight = useMediaQuery("(width >= 48rem)") ? ROW_HEIGHT.wide : ROW_HEIGHT.phone;
  const items = data?.items ?? [];
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => rowHeight,
    overscan: 10,
  });
  useLayoutEffect(() => virtualizer.measure(), [virtualizer, rowHeight]);

  const searchForm = useAppForm({
    defaultValues: { domain: "" },
    onSubmit: ({ value }) => {
      setDomain(value.domain);
      setPage(1);
    },
  });

  const purge = useMutation(purgeQueryLogMutation);
  const exportCsv = useMutation(exportQueryLogMutation);

  const handleExport = () => {
    exportCsv.mutate({ domain, action });
  };

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-3xl font-bold">Requêtes DNS</h1>
          {data ? (
            <p className="text-muted-foreground">{data.total} requêtes enregistrées</p>
          ) : (
            <SkeletonRows count={1} className="h-6 w-56" />
          )}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={handleExport}>
            <Download className="size-4" /> Exporter CSV
          </Button>
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="destructive" size="sm">
                <Trash2 className="size-4" /> Purger les logs
              </Button>
            </DialogTrigger>
            <DialogContent role="alertdialog">
              <DialogTitle>Supprimer tous les logs ?</DialogTitle>
              <DialogDescription>
                Toutes les requêtes enregistrées seront supprimées définitivement.
              </DialogDescription>
              <div className="mt-6 flex justify-end gap-2">
                <DialogClose asChild>
                  <Button variant="outline">Annuler</Button>
                </DialogClose>
                <DialogClose asChild>
                  <Button variant="destructive" onClick={() => purge.mutate()}>
                    Supprimer
                  </Button>
                </DialogClose>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <searchForm.AppForm>
          <searchForm.Form className="flex min-w-0 gap-2">
            <searchForm.AppField name="domain">
              {(field) => (
                <field.TextField
                  label="Filtrer par domaine"
                  hideLabel
                  placeholder="Filtrer par domaine…"
                  className="w-64 min-w-0"
                />
              )}
            </searchForm.AppField>
            <searchForm.SubmitButton variant="outline" aria-label="Rechercher">
              <Search className="size-4" />
            </searchForm.SubmitButton>
          </searchForm.Form>
        </searchForm.AppForm>
        <OptionSelect
          aria-label="Filtrer par action"
          value={action || "all"}
          options={ACTIONS}
          onValueChange={(value) => {
            setAction(value === "all" ? "" : value);
            setPage(1);
          }}
          className="w-48"
        />
      </div>

      <Card className="relative">
        <CardOverlay />
        <CardHeader className="px-4 md:px-6">
          <CardTitle>Historique</CardTitle>
        </CardHeader>
        <CardContent className="px-4 md:px-6">
          <div
            className={cn(
              "hidden gap-2 border-b border-border pb-2 text-xs text-muted-foreground md:grid",
              COLUMNS,
            )}
          >
            <span>Horodatage</span>
            <span>Domaine</span>
            <span>Client</span>
            <span>Action</span>
            <span>Temps</span>
          </div>
          <div
            ref={parentRef}
            className={cn(
              "h-[520px] overflow-auto transition-opacity duration-150 ease-out",
              isPlaceholderData && "opacity-60 delay-100",
            )}
          >
            {!data && <SkeletonRows count={13} className={ROW_CLASS} />}
            <div style={{ height: `${virtualizer.getTotalSize()}px`, position: "relative" }}>
              {virtualizer.getVirtualItems().map((row) => {
                const q = items[row.index];
                return (
                  <div
                    key={q._id}
                    className={cn(
                      "absolute left-0 flex w-full flex-col justify-center gap-1 text-sm md:grid md:items-center md:gap-2",
                      COLUMNS,
                      ROW_CLASS,
                    )}
                    style={{ transform: `translateY(${row.start}px)` }}
                  >
                    <div className="flex items-center justify-between gap-2 md:contents">
                      <span className="truncate font-mono md:order-2" title={q.domain}>
                        {q.domain}
                      </span>
                      <span className="md:order-4">
                        <ActionBadge action={q.action} />
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground md:contents md:text-sm">
                      <span className="shrink-0 md:order-1 md:truncate">
                        {formatDate(q.timestamp)}
                      </span>
                      <span
                        className="flex-1 truncate md:order-3 md:text-foreground"
                        title={q.clientIp}
                      >
                        {q.clientIp}
                      </span>
                      <span className="shrink-0 md:order-5 md:text-foreground">
                        {q.responseTimeMs} ms
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <Pagination page={page} totalPages={data?.totalPages} onChange={setPage} />
        </CardContent>
      </Card>
    </div>
  );
};

export const Route = createFileRoute("/_app/requetes")({
  component: QueriesPage,
});
