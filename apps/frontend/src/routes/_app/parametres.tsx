import { useState, type ReactNode } from "react";
import type { SettingsPatch } from "@mydns/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { RefreshCw } from "lucide-react";
import { OptionSelect } from "@/components/OptionSelect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle, CardOverlay } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { changePasswordMutation } from "@/api/auth";
import {
  flushCacheMutation,
  settingsQuery,
  systemInfoQuery,
  updateSettingsMutation,
} from "@/api/settings";
import { formatBytes, formatUptime } from "@/lib/utils";

const BLOCK_RESPONSES = [
  { value: "null_ip", label: "0.0.0.0 (null IP)" },
  { value: "nxdomain", label: "NXDOMAIN" },
] as const;

const SystemRow = ({ label, children }: { label: string; children: ReactNode }) => {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className="flex-1 text-right">{children}</span>
    </div>
  );
};

type SettingsDraft = Partial<Record<"upstreams" | "logRetentionDays" | "rateLimitPerIp", string>>;

const SettingsPage = () => {
  const { data: settings } = useQuery(settingsQuery);
  const { data: system } = useQuery(systemInfoQuery);

  const [draft, setDraft] = useState<SettingsDraft>({});
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const updateSettings = useMutation(updateSettingsMutation);
  const changePassword = useMutation({
    ...changePasswordMutation,
    onSuccess: () => {
      setCurrentPassword("");
      setNewPassword("");
    },
  });
  const flushCache = useMutation(flushCacheMutation);

  const handleSave = () => {
    const data: SettingsPatch = {};
    if (draft.upstreams !== undefined) {
      data.upstreams = draft.upstreams
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    }
    if (draft.logRetentionDays !== undefined) {
      data.logRetentionDays = Number(draft.logRetentionDays);
    }
    if (draft.rateLimitPerIp !== undefined) data.rateLimitPerIp = Number(draft.rateLimitPerIp);
    updateSettings.mutate(data, { onSuccess: () => setDraft({}) });
  };

  return (
    <div className="w-full space-y-6">
      <div>
        <h1 className="font-heading text-3xl font-bold">Paramètres</h1>
        <p className="text-muted-foreground">Configuration du serveur DNS</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="relative">
          <CardOverlay />
          <CardHeader>
            <CardTitle>DNS</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="upstreams">Serveurs upstream (séparés par virgule)</Label>
              <Input
                id="upstreams"
                disabled={!settings}
                value={draft.upstreams ?? settings?.upstreams.join(", ") ?? ""}
                onChange={(e) => setDraft({ ...draft, upstreams: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="block-response">Réponse de blocage</Label>
              <OptionSelect
                id="block-response"
                disabled={!settings}
                value={settings?.blockResponse}
                options={BLOCK_RESPONSES}
                onValueChange={(blockResponse) => updateSettings.mutate({ blockResponse })}
              />
            </div>
            <div className="flex items-center justify-between">
              <Label htmlFor="log-blocked-only">Logger uniquement les bloquées</Label>
              <Switch
                id="log-blocked-only"
                disabled={!settings}
                checked={settings?.logBlockedOnly ?? false}
                onCheckedChange={(v) => updateSettings.mutate({ logBlockedOnly: v })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="log-retention-days">Rétention des logs (jours)</Label>
              <Input
                id="log-retention-days"
                type="number"
                disabled={!settings}
                min={1}
                max={365}
                value={draft.logRetentionDays ?? settings?.logRetentionDays ?? ""}
                onChange={(e) => setDraft({ ...draft, logRetentionDays: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="rate-limit">Rate limit (req/s par IP)</Label>
              <Input
                id="rate-limit"
                type="number"
                disabled={!settings}
                min={10}
                max={1000}
                value={draft.rateLimitPerIp ?? settings?.rateLimitPerIp ?? ""}
                onChange={(e) => setDraft({ ...draft, rateLimitPerIp: e.target.value })}
              />
            </div>
            <Button onClick={handleSave} disabled={!settings}>
              Sauvegarder
            </Button>
          </CardContent>
        </Card>

        <Card className="relative">
          <CardOverlay />
          <CardHeader>
            <CardTitle>Système</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <SystemRow label="Version">{system?.version ?? "—"}</SystemRow>
            <SystemRow label="Uptime">{system ? formatUptime(system.uptime) : "—"}</SystemRow>
            <SystemRow label="Mémoire RSS">
              {system ? formatBytes(system.memoryUsage.rss) : "—"}
            </SystemRow>
            <SystemRow label="Cache DNS">
              {system ? `${system.cache.size} / ${system.cache.maxEntries}` : "—"}
            </SystemRow>
            <SystemRow label="Requêtes totales">{system?.dns.queriesTotal ?? "—"}</SystemRow>
            <Separator />
            <Button
              variant="outline"
              onClick={() => flushCache.mutate()}
              disabled={flushCache.isPending}
            >
              <RefreshCw className="size-4" /> Vider le cache DNS
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card className="relative">
        <CardOverlay />
        <CardHeader>
          <CardTitle>Sécurité</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 max-w-md">
          <div className="space-y-2">
            <Label htmlFor="current-password">Mot de passe actuel</Label>
            <Input
              id="current-password"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-password">Nouveau mot de passe</Label>
            <Input
              id="new-password"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>
          <Button
            onClick={() => changePassword.mutate({ currentPassword, newPassword })}
            disabled={!currentPassword || newPassword.length < 8}
          >
            Changer le mot de passe
          </Button>
          <output className="block min-h-5 text-sm text-muted-foreground">
            {changePassword.isSuccess && "Mot de passe mis à jour"}
          </output>
        </CardContent>
      </Card>
    </div>
  );
};

export const Route = createFileRoute("/_app/parametres")({
  component: SettingsPage,
});
