import { Link } from "react-router-dom";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardOverlay } from "@/components/ui/card";
import { Skeleton, SkeletonRows } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { formatDate, formatNumber } from "@/lib/utils";
import { prefetchOnIntent } from "@/pages/lazy";

export const DevicesPage = () => {
  const qc = useQueryClient();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [alias, setAlias] = useState("");

  const { data: devices } = useQuery({
    queryKey: ["devices"],
    queryFn: api.devices,
    refetchInterval: 30000,
  });

  const updateDevice = useMutation({
    mutationFn: (device: { id: string; alias: string }) =>
      api.updateDevice(device.id, { alias: device.alias }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["devices"] });
      setEditingId(null);
    },
  });

  return (
    <div className="w-full space-y-6">
      <div>
        <h1 className="font-heading text-3xl font-bold">Appareils</h1>
        {devices ? (
          <p className="text-muted-foreground">{devices.length} appareils détectés sur le réseau</p>
        ) : (
          <SkeletonRows count={1} className="h-6" />
        )}
      </div>

      <Card className="relative">
        <CardOverlay />
        <CardHeader>
          <CardTitle>Clients DNS</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[840px] table-fixed text-sm">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="pb-2 w-36 pr-4">IP</th>
                <th className="pb-2 pr-4">Alias</th>
                <th className="pb-2 w-28 pr-4">Requêtes</th>
                <th className="pb-2 w-28 pr-4">Bloquées</th>
                <th className="pb-2 w-44 pr-4">Dernière activité</th>
                <th className="w-32 pb-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {!devices &&
                Array.from({ length: 5 }, (_, i) => (
                  <tr key={i} className="h-[53px] border-b border-border/30">
                    <td colSpan={6}>
                      <Skeleton className="h-3 w-2/5" />
                    </td>
                  </tr>
                ))}
              {devices?.map((d) => (
                <tr key={d._id} className="border-b border-border/30">
                  <td className="py-2 pr-4 font-mono break-all">{d.ip}</td>
                  <td className="py-2 pr-4">
                    {editingId === d._id ? (
                      <Input
                        aria-label="Alias"
                        value={alias}
                        onChange={(e) => setAlias(e.target.value)}
                        className="h-8 w-40"
                      />
                    ) : (
                      (d.alias ?? <span className="text-muted-foreground">—</span>)
                    )}
                  </td>
                  <td className="py-2 pr-4">{formatNumber(d.queryCount)}</td>
                  <td className="py-2 pr-4">
                    <Badge variant="blocked">{formatNumber(d.blockedCount)}</Badge>
                  </td>
                  <td className="py-2 pr-4 text-muted-foreground">{formatDate(d.lastSeen)}</td>
                  <td className="py-2">
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        asChild
                        aria-label={`Voir ${d.alias ?? d.ip}`}
                      >
                        <Link to={`/appareils/${d._id}`} {...prefetchOnIntent("/appareils/:id")}>
                          <Eye className="size-4" />
                        </Link>
                      </Button>
                      {editingId === d._id ? (
                        <Button size="sm" onClick={() => updateDevice.mutate({ id: d._id, alias })}>
                          Sauver
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Renommer ${d.alias ?? d.ip}`}
                          onClick={() => {
                            setEditingId(d._id);
                            setAlias(d.alias ?? "");
                          }}
                        >
                          <Pencil className="size-4" />
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
};
