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
import { LoadError } from "@/components/LoadErrorBoundary";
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
import { formatDate, formatEntries, splitSourceUrl } from "@/lib/utils";

const SYNC_STATUS = {
  ok: { variant: "soft", label: "À jour" },
  error: { variant: "danger", label: "Échec" },
  pending: { variant: "outline", label: "En attente" },
} as const satisfies Record<SyncStatus, { variant: string; label: string }>;

const SourceUrl = ({ url }: { url: string }) => {
  const { folder, file } = splitSourceUrl(url);
  return (
    <p dir="ltr" className="flex text-xs text-muted-foreground" title={folder + file}>
      <span className="truncate">{folder}</span>
      <span className="max-w-full shrink-0 truncate">{file}</span>
    </p>
  );
};

const BlocklistsPage = () => {
  const [showForm, setShowForm] = useState(false);

  const { data: sources, isError: sourcesFailed } = useQuery(blocklistSourcesQuery);
  const { data: status } = useQuery(blocklistStatusQuery);

  const syncAll = useMutation(syncBlocklistsMutation);
  const createSource = useMutation(createBlocklistSourceMutation);
  const toggleSource = useMutation(updateBlocklistSourceMutation);
  const deleteSource = useMutation(deleteBlocklistSourceMutation);

  const syncing = syncAll.isPending || status?.syncing === true;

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
              <p>{formatEntries(status.entryCount)}</p>
              <p>Dernière sync : {status.lastSyncAt ? formatDate(status.lastSyncAt) : "Jamais"}</p>
            </div>
          ) : (
            <SkeletonRows count={2} className="h-6.5" />
          )}
        </div>
        <div className="flex flex-wrap gap-2">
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
          <Button onClick={() => syncAll.mutate()} disabled={syncing}>
            <ConfirmLabel succeededAt={syncAll.isSuccess ? syncAll.submittedAt : 0} done="Terminé">
              <RefreshCw className={`size-4 ${syncing ? "animate-spin" : ""}`} />
              <SwapText
                value={syncing ? "Synchronisation…" : "Synchroniser tout"}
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
          {!sources &&
            (sourcesFailed ? (
              <LoadError />
            ) : (
              <SkeletonRows count={2} className="h-[81px] border-b border-border/60" />
            ))}
          {sources && (
            <Rows className="-mb-4">
              {sources.length === 0 && (
                <Row key="empty" className="pb-4">
                  <p className="text-sm text-muted-foreground">
                    Aucune liste. Ajoutez-en une pour bloquer ses domaines.
                  </p>
                </Row>
              )}
              {sources.map((s) => (
                <Row key={s._id} className="pb-4">
                  <div className="flex items-center justify-between gap-4 border-b border-border/60 pb-4">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span
                          className="line-clamp-2 min-w-0 font-medium wrap-anywhere"
                          title={s.name}
                        >
                          {s.name}
                        </span>
                        <Badge variant={SYNC_STATUS[s.lastSyncStatus].variant} className="shrink-0">
                          {s.lastSyncStatus === "error" && <TriangleAlert />}
                          {SYNC_STATUS[s.lastSyncStatus].label}
                        </Badge>
                      </div>
                      <SourceUrl url={s.url} />
                      <p className="text-xs text-muted-foreground">
                        {s.format} · {formatEntries(s.entryCount)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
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
