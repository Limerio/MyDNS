import { Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Activity, Ban, Shield, Users } from "lucide-react";
import { LoadError, LoadErrorBoundary } from "@/components/LoadErrorBoundary";
import { StatCard } from "@/components/dashboard/StatCard";
import { QueryFeed } from "@/components/dashboard/QueryFeed";
import { Card, CardContent, CardHeader, CardTitle, CardOverlay } from "@/components/ui/card";
import { RollingCount } from "@/components/ui/rolling-count";
import { Skeleton, SkeletonRows } from "@/components/ui/skeleton";
import { statsOverviewQuery, statsTimelineQuery, topBlockedQuery } from "@/api/stats";
import { ActivityChart, prefetchChart } from "@/lib/charts";

const TOP_LIMIT = 10;

const DashboardPage = () => {
  const { data: overview, isError: overviewFailed } = useQuery(statsOverviewQuery);
  const { data: timeline, isError: timelineFailed } = useQuery(statsTimelineQuery("24h"));
  const { data: topBlocked, isError: topBlockedFailed } = useQuery(topBlockedQuery(TOP_LIMIT));

  return (
    <div className="w-full space-y-6">
      <div>
        <h1 className="font-heading text-3xl font-bold">Tableau de bord</h1>
        <p className="text-muted-foreground">Vue d'ensemble du filtrage DNS</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Requêtes (24h)"
          value={overview?.totalQueries24h}
          failed={overviewFailed}
          detail={{ value: overview?.cacheHitRate, prefix: "Taux de cache : ", suffix: " %" }}
          icon={Activity}
        />
        <StatCard
          title="Bloquées (24h)"
          value={overview?.blockedQueries24h}
          failed={overviewFailed}
          detail={{ value: overview?.blockedPercent, suffix: " % du trafic" }}
          icon={Ban}
        />
        <StatCard
          title="Clients actifs (24h)"
          value={overview?.activeClients24h}
          failed={overviewFailed}
          icon={Users}
        />
        <StatCard
          title="Entrées des listes"
          value={overview?.blocklistEntries}
          failed={overviewFailed}
          icon={Shield}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card className="relative">
          <CardOverlay />
          <CardHeader>
            <CardTitle>
              <h2>Activité DNS (24h)</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-80">
              {!timeline &&
                (timelineFailed ? <LoadError /> : <Skeleton className="h-full w-full" />)}
              {timeline?.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  Aucune requête sur les dernières 24 heures. Le graphique se remplit dès qu'un
                  appareil utilise MyDNS comme serveur DNS.
                </p>
              )}
              {timeline && timeline.length > 0 && (
                <LoadErrorBoundary>
                  <Suspense fallback={<Skeleton className="h-full w-full" />}>
                    <ActivityChart timeline={timeline} />
                  </Suspense>
                </LoadErrorBoundary>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="relative">
          <CardOverlay />
          <CardHeader>
            <CardTitle>
              <h2>Top domaines bloqués</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="min-h-80 divide-y divide-border/30">
              {!topBlocked &&
                (topBlockedFailed ? (
                  <LoadError />
                ) : (
                  <SkeletonRows count={TOP_LIMIT} className="h-8" />
                ))}
              {topBlocked?.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  Aucun domaine bloqué sur les dernières 24 heures.
                </p>
              )}
              {topBlocked?.map((item, i) => (
                <div
                  key={item.domain}
                  className="flex h-8 items-center justify-between gap-4 text-sm"
                >
                  <span className="truncate font-mono" title={item.domain}>
                    {item.domain}
                  </span>
                  <RollingCount value={item.count} index={i} total={topBlocked.length} />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <QueryFeed />
    </div>
  );
};

export const Route = createFileRoute("/_app/")({
  codeSplitGroupings: [],
  loader: () => prefetchChart(ActivityChart),
  component: DashboardPage,
});
