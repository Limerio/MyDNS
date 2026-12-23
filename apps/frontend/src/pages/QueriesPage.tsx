import { useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Download, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardOverlay } from "@/components/ui/card";
import { SkeletonRows } from "@/components/ui/skeleton";
import { ActionBadge } from "@/components/queries/ActionBadge";
import { Pagination } from "@/components/queries/Pagination";
import { api } from "@/lib/api";
import { cn, formatDate } from "@/lib/utils";
import { useScrollTop } from "@/lib/useScrollTop";

export function QueriesPage() {
  const [page, setPage] = useState(1);
  const [domain, setDomain] = useState("");
  const [action, setAction] = useState("");
  const [search, setSearch] = useState("");
  const parentRef = useRef<HTMLDivElement>(null);

  const { data, isPlaceholderData, refetch } = useQuery({
    queryKey: ["queries", page, domain, action],
    queryFn: () => api.queries({ page, limit: 50, domain: domain || undefined, action: action || undefined }),
    refetchInterval: 10000,
    placeholderData: keepPreviousData,
  });
  useScrollTop(parentRef, `${page} ${domain} ${action}`, isPlaceholderData);

  const virtualizer = useVirtualizer({
    count: data?.items.length ?? 0,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 40,
    overscan: 10,
  });

  const handleSearch = () => {
    setDomain(search);
    setPage(1);
  };

  const handlePurge = async () => {
    if (!confirm("Supprimer tous les logs ?")) return;
    await api.deleteQueries();
    void refetch();
  };

  const handleExport = async () => {
    await api.exportQueries({ action: action || undefined, domain: domain || undefined });
  };

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-3xl font-bold">Requêtes DNS</h1>
          {data ? <p className="text-muted-foreground">{data.total} requêtes enregistrées</p> : <SkeletonRows count={1} className="h-6 w-56" />}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => void handleExport()}>
            <Download className="size-4" /> Exporter CSV
          </Button>
          <Button variant="destructive" size="sm" onClick={() => void handlePurge()}>
            <Trash2 className="size-4" /> Purger les logs
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="flex min-w-0 gap-2">
          <Input placeholder="Filtrer par domaine…" value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.key === "Enter" && handleSearch()} className="w-64 min-w-0" />
          <Button variant="outline" onClick={handleSearch}><Search className="size-4" /></Button>
        </div>
        <select value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} className="h-9 rounded-md border border-input bg-background/60 px-3 text-sm">
          <option value="">Toutes les actions</option>
          <option value="allowed">Autorisées</option>
          <option value="blocked">Bloquées</option>
          <option value="cached">Cache</option>
        </select>
      </div>

      <Card className="relative">
        <CardOverlay />
        <CardHeader><CardTitle>Historique</CardTitle></CardHeader>
        <CardContent>
          <div className="grid grid-cols-[1fr_2fr_1fr_1fr_80px] gap-2 border-b border-border pb-2 text-xs text-muted-foreground">
            <span>Horodatage</span>
            <span>Domaine</span>
            <span>Client</span>
            <span>Action</span>
            <span>Temps</span>
          </div>
          <div ref={parentRef} className={cn("h-[520px] overflow-auto", isPlaceholderData && "opacity-60")}>
            {!data && <SkeletonRows count={13} className="h-10 border-b border-border/30" />}
            <div style={{ height: `${virtualizer.getTotalSize()}px`, position: "relative" }}>
              {virtualizer.getVirtualItems().map((row) => {
                const q = data!.items[row.index]!;
                return (
                  <div
                    key={q._id}
                    className="absolute left-0 grid w-full grid-cols-[1fr_2fr_1fr_1fr_80px] gap-2 border-b border-border/30 py-2 text-sm"
                    style={{ transform: `translateY(${row.start}px)` }}
                  >
                    <span className="truncate text-muted-foreground">{formatDate(q.timestamp)}</span>
                    <span className="truncate font-mono">{q.domain}</span>
                    <span className="truncate">{q.clientIp}</span>
                    <span><ActionBadge action={q.action} /></span>
                    <span>{q.responseTimeMs} ms</span>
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
}
