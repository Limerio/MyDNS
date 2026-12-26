import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import type { Device } from "@mydns/shared";
import { revalidateLogic } from "@tanstack/react-form";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Eye, MonitorSmartphone, Pencil } from "lucide-react";
import { useAppForm } from "@/components/form/useAppForm";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty } from "@/components/ui/empty";
import { Skeleton, SkeletonRows } from "@/components/ui/skeleton";
import { devicesQuery, updateDeviceMutation } from "@/api/devices";
import { aliasSchema } from "@/lib/schemas";
import { cn, formatCount, formatDate, formatNumber } from "@/lib/utils";

const ALIAS_FORM_ID = "device-alias";

interface AliasFormProps {
  device: Device;
  onSave: (alias: string) => void;
}

const AliasForm = ({ device, onSave }: AliasFormProps) => {
  const form = useAppForm({
    defaultValues: { alias: device.alias ?? "" },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: aliasSchema },
    onSubmit: ({ value }) => onSave(value.alias),
  });

  return (
    <form.AppForm>
      <form.Form id={ALIAS_FORM_ID} className="-my-1">
        <form.AppField name="alias">
          {(field) => (
            <field.TextField label="Alias" hideLabel maxLength={100} className="max-w-40" />
          )}
        </form.AppField>
      </form.Form>
    </form.AppForm>
  );
};

const DevicesPage = () => {
  const [editingId, setEditingId] = useState<string | null>(null);

  const { data: devices } = useQuery(devicesQuery);
  const updateDevice = useMutation(updateDeviceMutation);

  const handleSave = (id: string, alias: string) => {
    updateDevice.mutate({ id, alias }, { onSuccess: () => setEditingId(null) });
  };

  return (
    <div className="w-full space-y-6">
      <div data-sky-quiet>
        <h1 className="text-3xl font-bold">Appareils</h1>
        {devices ? (
          <p className="text-muted-foreground">
            {formatCount(devices.length, "appareil détecté", "appareils détectés")} sur le réseau
          </p>
        ) : (
          <SkeletonRows count={1} className="h-6.5" />
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Clients DNS</CardTitle>
        </CardHeader>
        <CardContent className="min-h-74.5 overflow-x-auto">
          {devices?.length === 0 && (
            <Empty icon={MonitorSmartphone} title="Aucun appareil détecté" className="h-68.5">
              Configurez MyDNS comme serveur DNS sur votre box ou sur un appareil. Il s’affiche ici
              dès sa première requête.
            </Empty>
          )}
          <table
            hidden={devices?.length === 0}
            className="w-full min-w-[840px] table-fixed text-sm"
          >
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="pb-2 w-36 pr-4">IP</th>
                <th className="pb-2 pr-4">Alias</th>
                <th className="pb-2 w-28 pr-4">Requêtes</th>
                <th className="pb-2 w-28 pr-4">Bloquées</th>
                <th className="pb-2 w-44 pr-4">Dernière activité</th>
                <th className="w-36 pb-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {!devices &&
                Array.from({ length: 5 }, (_, i) => (
                  <tr
                    key={i}
                    className="h-[49px] pointer-coarse:h-[61px] border-b border-border/60"
                  >
                    <td colSpan={6}>
                      <Skeleton className="h-3 w-2/5" />
                    </td>
                  </tr>
                ))}
              {devices?.map((d) => (
                <tr key={d._id} className="border-b border-border/60">
                  <td className="py-2 pr-4 break-all">{d.ip}</td>
                  <td className="py-2 pr-4 wrap-anywhere">
                    <div className="grid grid-cols-[minmax(0,1fr)] items-center *:col-start-1 *:row-start-1">
                      <span
                        className={cn(
                          !d.alias && "text-muted-foreground",
                          editingId === d._id && "invisible",
                        )}
                      >
                        {d.alias ?? "—"}
                      </span>
                      {editingId === d._id && (
                        <AliasForm device={d} onSave={(alias) => handleSave(d._id, alias)} />
                      )}
                    </div>
                  </td>
                  <td className="py-2 pr-4">{formatNumber(d.queryCount)}</td>
                  <td className="py-2 pr-4">
                    <Badge variant="soft">{formatNumber(d.blockedCount)}</Badge>
                  </td>
                  <td className="py-2 pr-4 text-muted-foreground">{formatDate(d.lastSeen)}</td>
                  <td className="py-2">
                    <div className="flex items-center gap-2">
                      <Button
                        variant="ghost"
                        size="icon"
                        asChild
                        aria-label={`Voir ${d.alias ?? d.ip}`}
                      >
                        <Link to="/appareils/$id" params={{ id: d._id }}>
                          <Eye className="size-4" />
                        </Link>
                      </Button>
                      {editingId === d._id ? (
                        <Button key="save" type="submit" form={ALIAS_FORM_ID} className="-my-1">
                          Sauver
                        </Button>
                      ) : (
                        <Button
                          key="rename"
                          variant="ghost"
                          size="icon"
                          aria-label={`Renommer ${d.alias ?? d.ip}`}
                          onClick={() => setEditingId(d._id)}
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

export const Route = createFileRoute("/_app/appareils/")({
  component: DevicesPage,
});
