import { useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, List } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty } from "@/components/ui/empty";
import { Skeleton, SkeletonRows } from "@/components/ui/skeleton";
import { ActionBadge } from "@/components/queries/ActionBadge";
import { Pagination } from "@/components/queries/Pagination";
import { deviceQuery, deviceQueryLogQuery } from "@/api/devices";
import { cn, formatDate, formatNumber } from "@/lib/utils";
import { useScrollTop } from "@/lib/useScrollTop";

const DeviceDetailPage = () => {
  const { id } = Route.useParams();
  const [page, setPage] = useState(1);
  const listRef = useRef<HTMLDivElement>(null);

  const { data: device } = useQuery(deviceQuery(id));
  const { data: queries, isPlaceholderData } = useQuery(deviceQueryLogQuery(id, page));
  useScrollTop(listRef, String(page), isPlaceholderData);

  const blockedPercent = device?.queryCount
    ? Math.round((device.blockedCount / device.queryCount) * 100)
    : 0;

  return (
    <div className="w-full space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" asChild aria-label="Retour aux appareils">
          <Link to="/appareils">
            <ArrowLeft className="size-4" />
          </Link>
        </Button>
        <div className="min-w-0" data-sky-quiet>
          <h1 className="flex min-h-10 items-center text-3xl font-bold wrap-anywhere">
            {device ? (device.alias ?? device.ip) : <Skeleton className="h-6 w-48" />}
          </h1>
          <p className="text-sm text-muted-foreground">{device?.ip ?? "—"}</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Requêtes</p>
            <p className="text-2xl font-bold">{device ? formatNumber(device.queryCount) : "—"}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Bloquées</p>
            <p className="text-2xl font-bold">{device ? formatNumber(device.blockedCount) : "—"}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Taux blocage</p>
            <p className="text-2xl font-bold">{device ? `${blockedPercent} %` : "—"}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Requêtes récentes</CardTitle>
        </CardHeader>
        <CardContent>
          <div
            ref={listRef}
            className={cn(
              "h-[520px] overflow-auto transition-opacity duration-150 ease-out",
              isPlaceholderData && "opacity-60 delay-100",
            )}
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
                  <tr key={q._id} className="border-b border-border/60">
                    <td className="py-2 pr-4 whitespace-nowrap text-muted-foreground">
                      {formatDate(q.timestamp)}
                    </td>
                    <td className="py-2 pr-4 break-all">{q.domain}</td>
                    <td className="py-2 pr-4">
                      <ActionBadge action={q.action} />
                    </td>
                    <td className="py-2">{q.responseTimeMs} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {queries?.items.length === 0 && (
              <Empty icon={List} title="Aucune requête" className="h-100">
                Les requêtes de cet appareil ont été purgées ou ne sont plus conservées.
              </Empty>
            )}
            {!queries && <SkeletonRows count={12} className="h-[43px] border-b border-border/60" />}
          </div>
          <Pagination page={page} totalPages={queries?.totalPages} onChange={setPage} />
        </CardContent>
      </Card>

      {device && device.tags.length > 0 && (
        <div className="flex flex-wrap gap-2" data-sky-quiet>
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

export const Route = createFileRoute("/_app/appareils/$id")({
  remountDeps: ({ params }) => params,
  component: DeviceDetailPage,
});
