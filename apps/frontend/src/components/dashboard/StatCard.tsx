import NumberFlow from "@number-flow/react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ROLL_TIMING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

interface StatCardProps {
  title: string;
  value: number | string | undefined;
  failed: boolean;
  detail?: string | { value: number | undefined; prefix?: string; suffix?: string };
  icon: LucideIcon;
}

export const StatCard = ({ title, value, failed, detail, icon: Icon }: StatCardProps) => {
  const missing = value === undefined;

  return (
    <Card className="gap-3">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        <Icon className="size-4 shrink-0 text-bright" aria-hidden />
      </CardHeader>
      <CardContent>
        <div className="relative flex h-12 items-center text-3xl font-bold">
          {typeof value === "string" ? (
            value
          ) : (
            <NumberFlow
              value={value ?? 0}
              locales="fr-FR"
              transformTiming={ROLL_TIMING}
              className={cn(missing && "invisible")}
            />
          )}
          {missing && (
            <div className="absolute inset-0 flex items-center">
              {failed ? (
                <span className="text-sm font-normal text-muted-foreground">Indisponible</span>
              ) : (
                <Skeleton className="h-6 w-24" />
              )}
            </div>
          )}
        </div>
        {detail && (
          <p
            className={cn(
              "flex h-6 items-center text-xs text-muted-foreground",
              missing && "invisible",
            )}
          >
            {typeof detail === "string" ? (
              detail
            ) : (
              <NumberFlow
                {...detail}
                value={detail.value ?? 0}
                locales="fr-FR"
                transformTiming={ROLL_TIMING}
              />
            )}
          </p>
        )}
      </CardContent>
    </Card>
  );
};
