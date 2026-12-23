import { useState } from "react";
import type { PatternType, Rule, RuleType } from "@mydns/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Plus, Trash2 } from "lucide-react";
import { OptionSelect } from "@/components/OptionSelect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle, CardOverlay } from "@/components/ui/card";
import { SkeletonRows } from "@/components/ui/skeleton";
import { ErrorNotice } from "@/components/layout/ErrorNotice";
import { createRuleMutation, deleteRuleMutation, rulesQuery } from "@/api/rules";

const RULE_TYPES = [
  { value: "deny", label: "Bloquer" },
  { value: "allow", label: "Autoriser" },
] as const;

const PATTERN_TYPES = [
  { value: "exact", label: "Exact" },
  { value: "wildcard", label: "Wildcard (*.example.com)" },
  { value: "regex", label: "Regex" },
] as const;

const detectPatternType = (pattern: string, selected: PatternType): PatternType => {
  if (selected !== "exact") return selected;
  if (pattern.startsWith("*.") || pattern.startsWith("/"))
    return pattern.startsWith("/") ? "regex" : "wildcard";
  return "exact";
};

const DeleteRuleButton = ({ rule }: { rule: Rule }) => {
  const [open, setOpen] = useState(false);
  const deleteRule = useMutation(deleteRuleMutation);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Supprimer la règle ${rule.pattern}`}>
          <Trash2 className="size-4 text-destructive" />
        </Button>
      </DialogTrigger>
      <DialogContent role="alertdialog">
        <DialogTitle>Supprimer la règle ?</DialogTitle>
        <ErrorNotice />
        <DialogDescription>
          <span className="font-mono break-all text-foreground">{rule.pattern}</span> sera retiré de
          la {rule.type === "deny" ? "blacklist" : "whitelist"}.
        </DialogDescription>
        <div className="mt-6 flex justify-end gap-2">
          <DialogClose asChild>
            <Button variant="outline">Annuler</Button>
          </DialogClose>
          <Button
            variant="destructive"
            disabled={deleteRule.isPending}
            onClick={() => deleteRule.mutate(rule._id, { onSuccess: () => setOpen(false) })}
          >
            Supprimer
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

interface RuleListProps {
  rules: Rule[] | undefined;
  emptyLabel: string;
}

const RuleList = ({ rules, emptyLabel }: RuleListProps) => (
  <div className="space-y-2">
    {!rules && <SkeletonRows count={3} className="h-[53px] border-b border-border/30" />}
    {rules?.length === 0 && <p className="text-muted-foreground text-sm">{emptyLabel}</p>}
    {rules?.map((r) => (
      <div key={r._id} className="flex items-center justify-between border-b border-border/30 py-2">
        <div>
          <span className="font-mono text-sm">{r.pattern}</span>
          {r.comment && <p className="text-xs text-muted-foreground">{r.comment}</p>}
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline">{r.patternType}</Badge>
          <DeleteRuleButton rule={r} />
        </div>
      </div>
    ))}
  </div>
);
const Count = ({ rules }: { rules: unknown[] | undefined }) => {
  return <span className="ml-1 inline-block min-w-9 text-left">({rules?.length ?? "–"})</span>;
};

const RulesPage = () => {
  const [pattern, setPattern] = useState("");
  const [comment, setComment] = useState("");
  const [type, setType] = useState<RuleType>("deny");
  const [patternType, setPatternType] = useState<PatternType>("exact");

  const { data: allowRules } = useQuery(rulesQuery("allow"));
  const { data: denyRules } = useQuery(rulesQuery("deny"));

  const createRule = useMutation(createRuleMutation);

  const handleCreate = () => {
    createRule.mutate(
      {
        type,
        pattern,
        patternType: detectPatternType(pattern, patternType),
        comment: comment || null,
        enabled: true,
        priority: 0,
      },
      {
        onSuccess: () => {
          setPattern("");
          setComment("");
        },
      },
    );
  };

  return (
    <div className="w-full space-y-6">
      <div>
        <h1 className="font-heading text-3xl font-bold">Règles</h1>
        <p className="text-muted-foreground">Whitelist et blacklist manuelles</p>
      </div>

      <Card className="relative">
        <CardOverlay />
        <CardHeader>
          <CardTitle>Ajouter une règle</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-2">
              <Label htmlFor="rule-type">Type</Label>
              <OptionSelect
                id="rule-type"
                value={type}
                options={RULE_TYPES}
                onValueChange={setType}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="rule-format">Format</Label>
              <OptionSelect
                id="rule-format"
                value={patternType}
                options={PATTERN_TYPES}
                onValueChange={setPatternType}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="rule-pattern">Domaine / motif</Label>
              <Input
                id="rule-pattern"
                value={pattern}
                onChange={(e) => setPattern(e.target.value)}
                placeholder="ads.example.com ou /^ads\\./"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="rule-comment">Commentaire</Label>
              <Input
                id="rule-comment"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Optionnel"
              />
            </div>
          </div>
          <Button className="mt-4" onClick={handleCreate} disabled={!pattern}>
            <Plus className="size-4" /> Ajouter
          </Button>
        </CardContent>
      </Card>

      <Tabs defaultValue="deny">
        <TabsList>
          <TabsTrigger value="deny">
            Blacklist <Count rules={denyRules} />
          </TabsTrigger>
          <TabsTrigger value="allow">
            Whitelist <Count rules={allowRules} />
          </TabsTrigger>
        </TabsList>
        <TabsContent value="deny">
          <Card className="relative">
            <CardOverlay />
            <CardContent className="pt-6">
              <RuleList rules={denyRules} emptyLabel="Aucune règle de blocage" />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="allow">
          <Card className="relative">
            <CardOverlay />
            <CardContent className="pt-6">
              <RuleList rules={allowRules} emptyLabel="Aucune règle d'autorisation" />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export const Route = createFileRoute("/_app/regles")({
  component: RulesPage,
});
