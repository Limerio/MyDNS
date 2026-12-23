import { useState } from "react";
import type { SyncStatus } from "@mydns/shared";
import { revalidateLogic } from "@tanstack/react-form";
import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Plus, RefreshCw, Trash2, TriangleAlert } from "lucide-react";
import { useAppForm } from "@/components/form/useAppForm";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { SkeletonRows } from "@/components/ui/skeleton";
import { SwapText } from "@/components/ui/swap-text";
import { Badge } from "@/components/ui/badge";
import { ConfirmLabel } from "@/components/ui/confirm-label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Row, Rows } from "@/components/ui/row-presence";
import { ErrorNotice } from "@/components/layout/ErrorNotice";
import {
  blocklistSourcesQuery,
  blocklistStatusQuery,
  createBlocklistSourceMutation,
  deleteBlocklistSourceMutation,
  syncBlocklistsMutation,
  updateBlocklistSourceMutation,
} from "@/api/blocklists";
import { sourceSchema } from "@/lib/schemas";
import { formatDate, formatNumber } from "@/lib/utils";

const STATUS_VARIANT = {
  ok: "soft",
  error: "danger",
  pending: "outline",
} as const satisfies Record<SyncStatus, string>;

const BlocklistsPage = () => {
  const [showForm, setShowForm] = useState(false);

  const { data: sources } = useQuery(blocklistSourcesQuery);
  const { data: status } = useQuery(blocklistStatusQuery);

  const syncAll = useMutation(syncBlocklistsMutation);
  const createSource = useMutation(createBlocklistSourceMutation);
  const toggleSource = useMutation(updateBlocklistSourceMutation);
  const deleteSource = useMutation(deleteBlocklistSourceMutation);

  const form = useAppForm({
    defaultValues: { name: "", url: "" },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: sourceSchema },
    onSubmit: ({ value, formApi }) =>
      createSource.mutate(
        { ...sourceSchema.parse(value), enabled: true, format: "domains", schedule: "daily" },
        {
          onSuccess: () => {
            setShowForm(false);
            formApi.reset();
          },
        },
      ),
  });

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-72" data-sky-quiet>
          <h1 className="text-3xl font-bold">Listes de blocage</h1>
          {status ? (
            <div className="text-muted-foreground">
              <p>{formatNumber(status.entryCount)} entrées</p>
              <p>Dernière sync : {status.lastSyncAt ? formatDate(status.lastSyncAt) : "Jamais"}</p>
            </div>
          ) : (
            <SkeletonRows count={2} className="h-6.5" />
          )}
        </div>
        <div className="flex gap-2">
          <Dialog open={showForm} onOpenChange={setShowForm}>
            <DialogTrigger asChild>
              <Button variant="outline">
                <Plus className="size-4" /> Ajouter
              </Button>
            </DialogTrigger>
            <DialogContent aria-describedby={undefined}>
              <DialogTitle>Ajouter une liste</DialogTitle>
              <ErrorNotice />
              <form.AppForm>
                <form.Form className="mt-6 space-y-4">
                  <form.AppField name="name">
                    {(field) => <field.TextField label="Nom" placeholder="Ma liste" />}
                  </form.AppField>
                  <form.AppField name="url">
                    {(field) => <field.TextField label="URL" placeholder="https://…" />}
                  </form.AppField>
                  <form.SubmitButton disabled={createSource.isPending}>Créer</form.SubmitButton>
                </form.Form>
              </form.AppForm>
            </DialogContent>
          </Dialog>
          <Button onClick={() => syncAll.mutate()} disabled={syncAll.isPending || status?.syncing}>
            <ConfirmLabel succeededAt={syncAll.isSuccess ? syncAll.submittedAt : 0} done="Terminé">
              <RefreshCw className={`size-4 ${syncAll.isPending ? "animate-spin" : ""}`} />
              <SwapText
                value={syncAll.isPending ? "Synchronisation…" : "Synchroniser tout"}
                options={["Synchronisation…", "Synchroniser tout"]}
              />
            </ConfirmLabel>
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Sources</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {!sources && <SkeletonRows count={2} className="h-[81px] border-b border-border/60" />}
          {sources && (
            <Rows className="-mb-4">
              {sources.map((s) => (
                <Row key={s._id} className="pb-4">
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{s.name}</span>
                        <Badge variant={STATUS_VARIANT[s.lastSyncStatus]}>
                          {s.lastSyncStatus === "error" && <TriangleAlert />}
                          {s.lastSyncStatus}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground truncate max-w-lg">{s.url}</p>
                      <p className="text-xs text-muted-foreground">
                        {s.format} · {formatNumber(s.entryCount)} entrées
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <Switch
                        aria-label={`Activer la liste ${s.name}`}
                        checked={s.enabled}
                        onCheckedChange={(v) => toggleSource.mutate({ id: s._id, enabled: v })}
                      />
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => deleteSource.mutate(s._id)}
                        aria-label={`Supprimer la liste ${s.name}`}
                      >
                        <Trash2 className="size-4 text-destructive" />
                      </Button>
                    </div>
                  </div>
                </Row>
              ))}
            </Rows>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export const Route = createFileRoute("/_app/listes")({
  component: BlocklistsPage,
});
