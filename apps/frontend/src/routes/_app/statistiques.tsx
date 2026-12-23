import { Suspense, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { LoadErrorBoundary } from "@/components/LoadErrorBoundary";
import { Card, CardContent, CardHeader, CardTitle, CardOverlay } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RollingCount } from "@/components/ui/rolling-count";
import { SkeletonRows } from "@/components/ui/skeleton";
import {
  statsTimelineQuery,
  topClientsQuery,
  topDomainsQuery,
  type StatsPeriod,
} from "@/api/stats";
import { prefetchChart, TrafficChart } from "@/lib/charts";

const TOP_LIMIT = 15;
const TOP_LIST = "min-h-[calc(412px+1.5rem)] space-y-2";

const StatsPage = () => {
  const [period, setPeriod] = useState<StatsPeriod>("24h");

  const { data: timeline } = useQuery({
    ...statsTimelineQuery(period),
    placeholderData: keepPreviousData,
  });
  const { data: topDomains } = useQuery(topDomainsQuery(TOP_LIMIT));
  const { data: topClients } = useQuery(topClientsQuery(TOP_LIMIT));

  return (
    <div className="w-full space-y-6">
      <div>
        <h1 className="font-heading text-3xl font-bold">Statistiques</h1>
        <p className="text-muted-foreground">Analyse du trafic DNS filtré</p>
      </div>

      <Tabs value={period} onValueChange={(v) => setPeriod(v === "7d" ? "7d" : "24h")}>
        <TabsList>
          <TabsTrigger value="24h">24 heures</TabsTrigger>
          <TabsTrigger value="7d">7 jours</TabsTrigger>
        </TabsList>
        <TabsContent value={period}>
          <Card className="relative">
            <CardOverlay />
            <CardHeader>
              <CardTitle>Timeline</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-80">
                <LoadErrorBoundary>
                  <Suspense fallback={null}>
                    {timeline && <TrafficChart timeline={timeline} />}
                  </Suspense>
                </LoadErrorBoundary>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="relative">
          <CardOverlay />
          <CardHeader>
            <CardTitle>Top domaines</CardTitle>
          </CardHeader>
          <CardContent className={TOP_LIST}>
            {!topDomains && <SkeletonRows count={TOP_LIMIT} className="h-5" />}
            {topDomains?.map((d, i) => (
              <div key={d.domain} className="flex items-center gap-3 text-sm">
                <span className="w-6 text-muted-foreground">{i + 1}</span>
                <span className="flex-1 truncate font-mono">{d.domain}</span>
                <RollingCount value={d.count} index={i} total={topDomains.length} />
              </div>
            ))}
          </CardContent>
        </Card>
        <Card className="relative">
          <CardOverlay />
          <CardHeader>
            <CardTitle>Top clients</CardTitle>
          </CardHeader>
          <CardContent className={TOP_LIST}>
            {!topClients && <SkeletonRows count={TOP_LIMIT} className="h-5" />}
            {topClients?.map((c, i) => (
              <div key={c.ip} className="flex items-center gap-3 text-sm">
                <span className="w-6 text-muted-foreground">{i + 1}</span>
                <span className="flex-1">{c.alias ?? c.ip}</span>
                <RollingCount value={c.count} index={i} total={topClients.length} />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export const Route = createFileRoute("/_app/statistiques")({
  loader: () => prefetchChart(TrafficChart),
  component: StatsPage,
});
