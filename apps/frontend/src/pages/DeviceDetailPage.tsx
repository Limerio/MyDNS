import { useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardOverlay } from "@/components/ui/card";
import { Skeleton, SkeletonRows } from "@/components/ui/skeleton";
import { ActionBadge } from "@/components/queries/ActionBadge";
import { Pagination } from "@/components/queries/Pagination";
import { api } from "@/lib/api";
import { cn, formatDate, formatNumber } from "@/lib/utils";
import { useScrollTop } from "@/lib/useScrollTop";
import { prefetchOnIntent } from "@/pages/lazy";

export const DeviceDetailPage = () => {
  const { id } = useParams<{ id: string }>();
  const [page, setPage] = useState(1);
  const listRef = useRef<HTMLDivElement>(null);

  const { data: device } = useQuery({
    queryKey: ["device", id],
    queryFn: () => api.getDevice(id!),
    enabled: !!id,
  });

  const { data: queries, isPlaceholderData } = useQuery({
    queryKey: ["device-queries", id, page],
    queryFn: () => api.deviceQueries(id!, page, 50),
    enabled: !!id,
    refetchInterval: 15000,
    placeholderData: keepPreviousData,
  });
  useScrollTop(listRef, String(page), isPlaceholderData);

  const blockedPercent = device?.queryCount
    ? Math.round((device.blockedCount / device.queryCount) * 100)
    : 0;

  return (
    <div className="w-full space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" asChild aria-label="Retour aux appareils">
          <Link to="/appareils" {...prefetchOnIntent("/appareils")}>
            <ArrowLeft className="size-4" />
          </Link>
        </Button>
        <div>
          <h1 className="flex min-h-9 items-center font-heading text-3xl font-bold">
            {device ? (device.alias ?? device.ip) : <Skeleton className="h-6 w-48" />}
          </h1>
          <p className="font-mono text-sm text-muted-foreground">{device?.ip ?? "—"}</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="relative">
          <CardOverlay />
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Requêtes</p>
            <p className="font-heading text-2xl font-bold">
              {device ? formatNumber(device.queryCount) : "—"}
            </p>
          </CardContent>
        </Card>
        <Card className="relative">
          <CardOverlay />
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Bloquées</p>
            <p className="font-heading text-2xl font-bold">
              {device ? formatNumber(device.blockedCount) : "—"}
            </p>
          </CardContent>
        </Card>
        <Card className="relative">
          <CardOverlay />
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Taux blocage</p>
            <p className="font-heading text-2xl font-bold">
              {device ? `${blockedPercent} %` : "—"}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="relative">
        <CardOverlay />
        <CardHeader>
          <CardTitle>Requêtes récentes</CardTitle>
        </CardHeader>
        <CardContent>
          <div
            ref={listRef}
            className={cn("h-[520px] overflow-auto", isPlaceholderData && "opacity-60")}
          >
            <table className="w-full min-w-[640px] table-fixed text-sm">
              <thead>
                <tr className="border-b border-border text-left text-muted-foreground">
                  <th className="pb-2 w-44 pr-4">Horodatage</th>
                  <th className="pb-2 pr-4">Domaine</th>
                  <th className="pb-2 w-28 pr-4">Action</th>
                  <th className="w-20 pb-2">Temps</th>
                </tr>
              </thead>
              <tbody>
                {queries?.items.map((q) => (
                  <tr key={q._id} className="border-b border-border/30">
                    <td className="py-2 pr-4 whitespace-nowrap text-muted-foreground">
                      {formatDate(q.timestamp)}
                    </td>
                    <td className="py-2 pr-4 font-mono break-all">{q.domain}</td>
                    <td className="py-2 pr-4">
                      <ActionBadge action={q.action} />
                    </td>
                    <td className="py-2">{q.responseTimeMs} ms</td>
                  </tr>
                ))}
                {queries?.items.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-4 text-muted-foreground">
                      Aucune requête
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            {!queries && <SkeletonRows count={12} className="h-[39px] border-b border-border/30" />}
          </div>
          <Pagination page={page} totalPages={queries?.totalPages} onChange={setPage} />
        </CardContent>
      </Card>

      {device && device.tags.length > 0 && (
        <div className="flex gap-2">
          {device.tags.map((tag) => (
            <Badge key={tag} variant="outline">
              {tag}
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
};
