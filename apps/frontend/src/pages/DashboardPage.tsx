import { Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, Ban, HardDrive, Users } from "lucide-react";
import { LoadErrorBoundary } from "@/components/LoadErrorBoundary";
import { StatCard } from "@/components/dashboard/StatCard";
import { QueryFeed } from "@/components/dashboard/QueryFeed";
import { Card, CardContent, CardHeader, CardTitle, CardOverlay } from "@/components/ui/card";
import { SkeletonRows } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { formatNumber } from "@/lib/utils";
import { ActivityChart } from "@/pages/lazy";

export const DashboardPage = () => {
  const { data: overview } = useQuery({
    queryKey: ["stats-overview"],
    queryFn: api.statsOverview,
    refetchInterval: 30000,
  });
  const { data: timeline } = useQuery({
    queryKey: ["stats-timeline"],
    queryFn: () => api.statsTimeline("24h"),
    refetchInterval: 60000,
  });
  const { data: topBlocked } = useQuery({
    queryKey: ["top-blocked"],
    queryFn: () => api.topBlocked(10),
    refetchInterval: 60000,
  });

  return (
    <div className="w-full space-y-6">
      <div>
        <h1 className="font-heading text-3xl font-bold">Tableau de bord</h1>
        <p className="text-muted-foreground">Vue d'ensemble du filtrage DNS</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Requêtes (24h)" value={overview?.totalQueries24h ?? 0} icon={Activity} />
        <StatCard
          title="Bloquées (24h)"
          value={overview?.blockedQueries24h ?? 0}
          description={`${overview?.blockedPercent ?? 0} % du trafic`}
          icon={Ban}
        />
        <StatCard title="Clients actifs" value={overview?.activeClients24h ?? 0} icon={Users} />
        <StatCard
          title="Entrées blocklist"
          value={overview?.blocklistEntries ?? 0}
          description={`Cache: ${overview?.cacheHitRate ?? 0} %`}
          icon={HardDrive}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card className="relative">
          <CardOverlay />
          <CardHeader>
            <CardTitle>Activité DNS (24h)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-70">
              <LoadErrorBoundary>
                <Suspense fallback={null}>
                  <ActivityChart timeline={timeline} />
                </Suspense>
              </LoadErrorBoundary>
            </div>
          </CardContent>
        </Card>

        <QueryFeed />
      </div>

      <Card className="relative">
        <CardOverlay />
        <CardHeader>
          <CardTitle>Top domaines bloqués</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {!topBlocked && <SkeletonRows count={10} className="h-[37px]" />}
            {topBlocked?.length === 0 && <p className="text-muted-foreground">Aucune donnée</p>}
            {topBlocked?.map((item) => (
              <div
                key={item.domain}
                className="flex items-center justify-between border-b border-border/30 py-2 text-sm"
              >
                <span className="truncate font-mono">{item.domain}</span>
                <span className="text-muted-foreground">{formatNumber(item.count)}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
