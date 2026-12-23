import { useState } from "react";
import type { Rule } from "@mydns/shared";
import { revalidateLogic } from "@tanstack/react-form";
import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Plus, Trash2 } from "lucide-react";
import type * as z from "zod/mini";
import { useAppForm } from "@/components/form/useAppForm";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmLabel } from "@/components/ui/confirm-label";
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
import { Row, Rows } from "@/components/ui/row-presence";
import { SkeletonRows } from "@/components/ui/skeleton";
import { ErrorNotice } from "@/components/layout/ErrorNotice";
import { createRuleMutation, deleteRuleMutation, rulesQuery } from "@/api/rules";
import { ruleSchema } from "@/lib/schemas";

const EMPTY_RULE: z.input<typeof ruleSchema> = {
  type: "deny",
  pattern: "",
  patternType: "exact",
  comment: "",
};

const RULE_TYPES = [
  { value: "deny", label: "Bloquer" },
  { value: "allow", label: "Autoriser" },
] as const;

const PATTERN_TYPES = [
  { value: "exact", label: "Exact" },
  { value: "wildcard", label: "Wildcard (*.example.com)" },
  { value: "regex", label: "Regex" },
] as const;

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
    {rules && (
      <div>
        <Rows className="text-sm text-muted-foreground">
          {rules.length === 0 && (
            <Row key="empty" className="pb-2">
              <p>{emptyLabel}</p>
            </Row>
          )}
        </Rows>
        <Rows className="-mb-2">
          {rules.map((r) => (
            <Row key={r._id} className="pb-2">
              <div className="flex items-center justify-between border-b border-border/30 py-2">
                <div>
                  <span className="font-mono text-sm">{r.pattern}</span>
                  {r.comment && <p className="text-xs text-muted-foreground">{r.comment}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{r.patternType}</Badge>
                  <DeleteRuleButton rule={r} />
                </div>
              </div>
            </Row>
          ))}
        </Rows>
      </div>
    )}
  </div>
);
const Count = ({ rules }: { rules: unknown[] | undefined }) => {
  return <span className="ml-1 inline-block min-w-9 text-left">({rules?.length ?? "–"})</span>;
};

const RulesPage = () => {
  const { data: allowRules } = useQuery(rulesQuery("allow"));
  const { data: denyRules } = useQuery(rulesQuery("deny"));

  const createRule = useMutation(createRuleMutation);

  const form = useAppForm({
    defaultValues: EMPTY_RULE,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: ruleSchema },
    onSubmit: ({ value, formApi }) =>
      createRule.mutate(
        { ...ruleSchema.parse(value), enabled: true, priority: 0 },
        {
          onSuccess: () =>
            formApi.reset(
              { ...EMPTY_RULE, type: value.type, patternType: value.patternType },
              { keepDefaultValues: true },
            ),
        },
      ),
  });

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
          <form.AppForm>
            <form.Form>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <form.AppField name="type">
                  {(field) => <field.SelectField label="Type" options={RULE_TYPES} />}
                </form.AppField>
                <form.AppField name="patternType">
                  {(field) => <field.SelectField label="Format" options={PATTERN_TYPES} />}
                </form.AppField>
                <form.AppField name="pattern">
                  {(field) => (
                    <field.TextField
                      label="Domaine / motif"
                      placeholder="ads.example.com ou /^ads\\./"
                    />
                  )}
                </form.AppField>
                <form.AppField name="comment">
                  {(field) => <field.TextField label="Commentaire" placeholder="Optionnel" />}
                </form.AppField>
              </div>
              <form.SubmitButton className="mt-4" disabled={createRule.isPending}>
                <ConfirmLabel
                  succeededAt={createRule.isSuccess ? createRule.submittedAt : 0}
                  done="Ajoutée"
                >
                  <Plus className="size-4" /> Ajouter
                </ConfirmLabel>
              </form.SubmitButton>
            </form.Form>
          </form.AppForm>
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
