import { Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Activity, Ban, HardDrive, Users } from "lucide-react";
import { LoadErrorBoundary } from "@/components/LoadErrorBoundary";
import { StatCard } from "@/components/dashboard/StatCard";
import { QueryFeed } from "@/components/dashboard/QueryFeed";
import { Card, CardContent, CardHeader, CardTitle, CardOverlay } from "@/components/ui/card";
import { RollingCount } from "@/components/ui/rolling-count";
import { SkeletonRows } from "@/components/ui/skeleton";
import { statsOverviewQuery, statsTimelineQuery, topBlockedQuery } from "@/api/stats";
import { ActivityChart, prefetchChart } from "@/lib/charts";

const DashboardPage = () => {
  const { data: overview } = useQuery(statsOverviewQuery);
  const { data: timeline } = useQuery(statsTimelineQuery("24h"));
  const { data: topBlocked } = useQuery(topBlockedQuery(10));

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
          detail={{ value: overview?.blockedPercent ?? 0, suffix: " % du trafic" }}
          icon={Ban}
        />
        <StatCard title="Clients actifs" value={overview?.activeClients24h ?? 0} icon={Users} />
        <StatCard
          title="Entrées blocklist"
          value={overview?.blocklistEntries ?? 0}
          detail={{ value: overview?.cacheHitRate ?? 0, prefix: "Cache: ", suffix: " %" }}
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
                  {timeline && <ActivityChart timeline={timeline} />}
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
            {topBlocked?.map((item, i) => (
              <div
                key={item.domain}
                className="flex items-center justify-between border-b border-border/30 py-2 text-sm"
              >
                <span className="truncate font-mono">{item.domain}</span>
                <RollingCount value={item.count} index={i} total={topBlocked.length} />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export const Route = createFileRoute("/_app/")({
  codeSplitGroupings: [],
  loader: () => prefetchChart(ActivityChart),
  component: DashboardPage,
});
